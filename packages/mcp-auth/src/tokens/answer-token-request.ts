import { toSettledResult } from '@zgeoff/std';
import type { RouteContext } from '../sign-in/route-context.ts';
import { removeGrantRows } from '../store/remove-grant-rows.ts';
import type { GrantID, Requester } from '../types.ts';
import { deriveTokenHash } from '../utils/derive-token-hash.ts';
import { readBodyText } from '../utils/read-body-text.ts';
import { MAX_FORM_BYTES } from '../utils/read-form.ts';
import { answerClientCredentialsRequest } from './answer-client-credentials-request.ts';
import { buildBetterAuthRequest } from './build-better-auth-request.ts';
import { buildOAuthError } from './build-oauth-error.ts';
import { readErrorCode } from './read-error-code.ts';
import { recordTokenExchange } from './record-token-exchange.ts';
import { removeTokenSessions } from './remove-token-sessions.ts';

export async function answerTokenRequest(
  ctx: RouteContext,
  request: Request,
  requester: Requester,
): Promise<Response> {
  const body = await readBodyText(request, MAX_FORM_BYTES);

  if (body === null) {
    const refused = buildOAuthError(
      400,
      'invalid_request',
      'the request body is missing or too large',
    );

    await recordTokenExchange(ctx, {
      form: new URLSearchParams(),
      response: refused,
      path: new URL(request.url).pathname,
      requester,
    });

    return refused;
  }

  const form = new URLSearchParams(body);

  if (form.get('grant_type') === 'client_credentials') {
    return answerClientCredentialsRequest(ctx, request, form, requester);
  }

  const answer = await answerExchange(ctx, request, { form, body });

  await recordTokenExchange(ctx, {
    form,
    response: answer,
    path: new URL(request.url).pathname,
    requester,
  });

  return answer;
}

interface TokenForm {
  readonly form: Readonly<URLSearchParams>;
  readonly body: string;
}

// Only a refresh of a token the core holds takes a turn, so a caller without one
// can fill no queue.
async function answerExchange(
  ctx: RouteContext,
  request: Request,
  exchange: TokenForm,
): Promise<Response> {
  if (hasUnclearField(exchange.form)) {
    return buildOAuthError(400, 'invalid_request', 'a parameter is repeated or malformed');
  }

  const refreshToken = exchange.form.get('refresh_token');

  const refreshing = await readRefreshToken(ctx, exchange.form);

  return refreshing === null || refreshToken === null
    ? runExchange(ctx, request, exchange)
    : runInTurn(ctx.refreshes, deriveTokenHash(refreshToken), () =>
        runExchange(ctx, request, exchange),
      );
}

// better-auth keeps the last of a repeated field and trims the grant type, so
// it could serve another refresh than the one checked here.
function hasUnclearField(form: Readonly<URLSearchParams>): boolean {
  const grantType = form.get('grant_type');

  return (
    ['grant_type', 'refresh_token', 'client_id'].some((name) => form.getAll(name).length > 1) ||
    grantType !== (grantType?.trim() ?? null)
  );
}

interface RefreshToken {
  readonly grantID: GrantID;
  readonly clientID: string;

  // replaced or revoked, and past the time in which better-auth repeats its answer
  readonly isSpent: boolean;
}

// The refresh token of a refresh request, read before better-auth spends it.
async function readRefreshToken(
  ctx: RouteContext,
  form: Readonly<URLSearchParams>,
): Promise<RefreshToken | null> {
  const refreshToken = form.get('refresh_token');

  if (form.get('grant_type') !== 'refresh_token' || refreshToken === null) {
    return null;
  }

  const row = await ctx.store.db
    .selectFrom('oauthRefreshToken')
    .select(['userId', 'clientId', 'revoked', 'rotatedAt', 'rotationReplayExpiresAt'])
    .where('token', '=', deriveTokenHash(refreshToken))
    .executeTakeFirst();

  if (row === undefined) {
    return null;
  }

  return {
    grantID: row.userId,
    clientID: row.clientId,
    isSpent:
      (row.revoked !== null || row.rotatedAt !== null) &&
      !isRepeatable(row.rotationReplayExpiresAt),
  };
}

// better-auth compares the same column with the system clock.
function isRepeatable(expiresAt: string | null): boolean {
  return expiresAt !== null && Date.parse(expiresAt) >= Date.now();
}

async function runExchange(
  ctx: RouteContext,
  request: Request,
  exchange: TokenForm,
): Promise<Response> {
  const form = exchange.form;

  const refreshing = await readRefreshToken(ctx, form);

  // A refresh token that its own client presents this long after the core
  // replaced it means the client lost track of its tokens, or someone copied
  // them.
  if (refreshing?.isSpent === true && refreshing.clientID === form.get('client_id')) {
    await removeGrantRows(ctx.store, [refreshing.grantID]);

    return buildOAuthError(400, 'invalid_grant', 'the refresh token was already used');
  }

  const response = await ctx.store.auth.handler(
    buildBetterAuthRequest(ctx.origin, request, { path: '/oauth2/token', body: exchange.body }),
  );

  if (response.ok) {
    await removeTokenSessions(ctx.store);
  }

  return response.ok ? response : readRefusal(ctx, { response, form, refreshing });
}

interface Refusal {
  readonly response: Response;
  readonly form: Readonly<URLSearchParams>;
  readonly refreshing: RefreshToken | null;
}

// A refresh that loses a race with a revoke fails on the foreign key of its
// new tokens or as `user not found`, and the grant is gone. One that loses to
// another refresh of the token gets `invalid_grant` once the winner spent it.
async function readRefusal(ctx: RouteContext, refusal: Refusal): Promise<Response> {
  const refreshing = refusal.refreshing;

  if (refreshing === null) {
    return refusal.response;
  }

  const grant = await ctx.store.db
    .selectFrom('user')
    .select('id')
    .where('id', '=', refreshing.grantID)
    .executeTakeFirst();

  if (grant === undefined) {
    return buildOAuthError(400, 'invalid_grant', 'the grant was revoked');
  }

  const isOwnClient = refreshing.clientID === refusal.form.get('client_id');

  if (
    !refreshing.isSpent &&
    isOwnClient &&
    (await readErrorCode(refusal.response)) === 'invalid_grant'
  ) {
    const now = await readRefreshToken(ctx, refusal.form);

    // better-auth removes the row of a token replayed too late
    if (now === null || now.isSpent) {
      await removeGrantRows(ctx.store, [refreshing.grantID]);

      return buildOAuthError(400, 'invalid_grant', 'the refresh token was already used');
    }
  }

  return refusal.response;
}

// Runs the refreshes of one token one after another. better-auth stores the
// answer it repeats only once the first refresh is done, so a refresh beside it
// would be refused.
async function runInTurn(
  refreshes: Map<string, Promise<Response>>,
  tokenHash: string,
  refresh: () => Promise<Response>,
): Promise<Response> {
  const before = refreshes.get(tokenHash);

  const turn = (async () => {
    if (before !== undefined) {
      await toSettledResult(before);
    }

    return refresh();
  })();

  refreshes.set(tokenHash, turn);

  try {
    return await turn;
  } finally {
    if (refreshes.get(tokenHash) === turn) {
      refreshes.delete(tokenHash);
    }
  }
}
