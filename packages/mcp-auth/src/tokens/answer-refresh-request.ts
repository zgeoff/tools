import { match } from 'ts-pattern';
import type { RouteContext } from '../sign-in/route-context.ts';
import { buildBetterAuthRequest } from './build-better-auth-request.ts';
import { buildOAuthError } from './build-oauth-error.ts';
import { buildRefreshRequestKey } from './build-refresh-request-key.ts';
import { readRefreshToken } from './read-refresh-token.ts';
import type { RefreshToken, RefreshTokenState } from './read-refresh-token.ts';
import { removeTokenSessions } from './remove-token-sessions.ts';
import { revokeOlderRefreshTokens } from './revoke-older-refresh-tokens.ts';
import { runInTurn } from './run-in-turn.ts';
import type { TokenAnswer, TokenForm } from './types.ts';

// Null for a request that is no refresh of a token the core holds. Only such a
// refresh takes a turn, so a caller without a token can fill no queue. One turn
// per grant keeps its other refreshes out between the check and the writes.
export async function answerRefreshRequest(
  ctx: RouteContext,
  request: Request,
  exchange: TokenForm,
): Promise<TokenAnswer | null> {
  const token = exchange.form.get('refresh_token');

  if (exchange.form.get('grant_type') !== 'refresh_token' || token === null) {
    return null;
  }

  const presented = await readRefreshToken(ctx.store, token);

  return presented === null
    ? null
    : runInTurn(ctx.refreshes, presented.grantID, () => runRefresh(ctx, request, exchange, token));
}

async function runRefresh(
  ctx: RouteContext,
  request: Request,
  exchange: TokenForm,
  token: string,
): Promise<TokenAnswer> {
  // Read again: the refresh before this one may have changed the token.
  const refreshing = await readRefreshToken(ctx.store, token);

  if (refreshing === null) {
    return toRefusal('the grant was revoked');
  }

  const isOwnClient = refreshing.clientID === exchange.form.get('client_id');
  const requestKey = buildRefreshRequestKey(exchange.form, refreshing);

  // A rollback by another user of the connection can undo a refresh. The token
  // is then unused again, and the saved answer holds tokens that do not exist.
  const repeated =
    isOwnClient && refreshing.isReplaced
      ? ctx.refreshAnswers.findAnswer(refreshing.tokenHash, requestKey)
      : null;

  if (repeated !== null) {
    return { response: repeated, isReopened: false };
  }

  const canRefresh =
    refreshing.state === 'live' || (refreshing.state === 'replaced' && isOwnClient);

  // better-auth ends the grant of a revoked token, so none reaches it.
  if (!canRefresh) {
    return toRefusal(pickRefusalText(refreshing.state));
  }

  const isReopened = refreshing.state === 'replaced';

  if (isReopened) {
    await reopenRefreshToken(ctx, refreshing);
  }

  const response = await ctx.store.auth.handler(
    buildBetterAuthRequest(ctx.origin, request, { path: '/oauth2/token', body: exchange.body }),
  );

  if (!response.ok) {
    return { response: await readRefusal(ctx, response, refreshing), isReopened };
  }

  await revokeOlderRefreshTokens(ctx.store, refreshing.grantID);
  await removeTokenSessions(ctx.store);

  await ctx.refreshAnswers.writeAnswer(refreshing.tokenHash, requestKey, response);

  return { response, isReopened };
}

function toRefusal(description: string): TokenAnswer {
  return { response: buildOAuthError(400, 'invalid_grant', description), isReopened: false };
}

function pickRefusalText(state: RefreshTokenState): string {
  return match(state)
    .with('expired', () => 'the refresh token expired')
    .with('revoked', () => 'the refresh token was revoked')
    .with('live', 'replaced', 'stale', () => 'the refresh token was already used')
    .exhaustive();
}

// rotatedAt stays, so the tokens issued before this one stay stale even when
// better-auth then refuses the request.
async function reopenRefreshToken(ctx: RouteContext, refreshing: RefreshToken): Promise<void> {
  await ctx.store.db
    .updateTable('oauthRefreshToken')
    .set({ revoked: null })
    .where('token', '=', refreshing.tokenHash)
    .execute();
}

// A refresh that loses a race with a revoke fails on the foreign key of its
// new tokens or as `user not found`, and the grant is gone.
async function readRefusal(
  ctx: RouteContext,
  response: Response,
  refreshing: RefreshToken,
): Promise<Response> {
  const grant = await ctx.store.db
    .selectFrom('user')
    .select('id')
    .where('id', '=', refreshing.grantID)
    .executeTakeFirst();

  return grant === undefined
    ? buildOAuthError(400, 'invalid_grant', 'the grant was revoked')
    : response;
}
