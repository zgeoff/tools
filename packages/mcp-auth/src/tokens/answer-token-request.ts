import type { RouteContext } from '../sign-in/route-context.ts';
import type { Requester } from '../types.ts';
import { hasRepeatedField } from '../utils/has-repeated-field.ts';
import { readBodyText } from '../utils/read-body-text.ts';
import { MAX_FORM_BYTES } from '../utils/read-form.ts';
import { answerClientCredentialsRequest } from './answer-client-credentials-request.ts';
import { answerRefreshRequest } from './answer-refresh-request.ts';
import { buildBetterAuthRequest } from './build-better-auth-request.ts';
import { buildOAuthError } from './build-oauth-error.ts';
import { recordTokenExchange } from './record-token-exchange.ts';
import { removeTokenSessions } from './remove-token-sessions.ts';
import type { TokenAnswer, TokenForm } from './types.ts';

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
      answer: { response: refused, isReopened: false },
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
    answer,
    path: new URL(request.url).pathname,
    requester,
  });

  return answer.response;
}

async function answerExchange(
  ctx: RouteContext,
  request: Request,
  exchange: TokenForm,
): Promise<TokenAnswer> {
  if (hasUnclearField(exchange.form)) {
    return {
      response: buildOAuthError(400, 'invalid_request', 'a parameter is repeated or malformed'),
      isReopened: false,
    };
  }

  const refreshed = await answerRefreshRequest(ctx, request, exchange);

  if (refreshed !== null) {
    return refreshed;
  }

  const response = await ctx.store.auth.handler(
    buildBetterAuthRequest(ctx.origin, request, { path: '/oauth2/token', body: exchange.body }),
  );

  if (response.ok) {
    await removeTokenSessions(ctx.store);
  }

  return { response, isReopened: false };
}

// better-auth keeps the last of a repeated field and trims the grant type, so
// it could serve another refresh than the one checked here.
function hasUnclearField(form: Readonly<URLSearchParams>): boolean {
  const grantType = form.get('grant_type');

  return (
    hasRepeatedField(form, ['grant_type', 'refresh_token', 'client_id']) ||
    grantType !== (grantType?.trim() ?? null)
  );
}
