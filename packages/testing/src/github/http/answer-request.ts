import { answerGraphQL } from '../graphql/answer-graphql.ts';
import type { FakeState } from '../state/types.ts';
import { answerError } from './answer-error.ts';
import { answerReset } from './answer-reset.ts';
import { answerRoute } from './answer-route.ts';
import type { Bases } from './build-bases.ts';
import type { CompiledRoute } from './compile-routes.ts';
import { pickCaller } from './pick-caller.ts';

export interface Fake {
  readonly state: FakeState;
  readonly bases: Bases;
  readonly api: readonly CompiledRoute[];
  readonly raw: readonly CompiledRoute[];
}

// The fake's own answer to a request, with no wrapper around it.
export async function answerRequest(
  fake: Fake,
  request: Request,
  arrivedAt: number,
): Promise<Response> {
  const url = new URL(request.url);

  const bases = fake.bases;

  if (request.method === 'POST' && url.pathname === bases.graphqlPath) {
    return answerGraphQLRequest(fake, request, arrivedAt);
  }

  const rawPrefix = new URL(bases.rawBase).pathname.replace(/\/$/u, '');

  const isRaw = `${url.origin}${url.pathname}`.startsWith(`${bases.rawBase}/`);
  const prefix = isRaw ? rawPrefix : bases.prefix;

  // A request outside the prefix matches no route.
  const path = url.pathname.startsWith(`${prefix}/`) ? url.pathname.slice(prefix.length) : '';

  const found = (isRaw ? fake.raw : fake.api).find(
    (compiled) => compiled.route.method === request.method && compiled.pattern.test(path),
  );

  if (found === undefined) {
    return answerError(501, `The fake GitHub has no route for ${request.method} ${url.pathname}`);
  }

  const text = await request.text();

  // Checked after the last await: from here the answer reads and writes in one turn.
  if (fake.state.resets !== arrivedAt) {
    return answerReset();
  }

  const picked = pickCaller(fake.state, request.headers.get('authorization'));

  if (!picked.isValid) {
    return picked.refusal;
  }

  const body = parseJSON(text);

  if (body === undefined) {
    return answerError(400, 'Problems parsing JSON');
  }

  const groups = found.pattern.exec(path)?.groups ?? {};

  return answerRoute(found.route, {
    state: fake.state,
    caller: picked.caller,
    params: Object.fromEntries(
      Object.entries(groups).map(([name, value]) => [name, decodeURIComponent(value ?? '')]),
    ),
    url,
    apiBase: `${url.origin}${bases.prefix}`,
    htmlBase: bases.htmlBase,
    rawBase: bases.rawBase,
    headers: request.headers,
    body,
  });
}

async function answerGraphQLRequest(
  fake: Fake,
  request: Request,
  arrivedAt: number,
): Promise<Response> {
  const text = await request.text();

  if (fake.state.resets !== arrivedAt) {
    return answerReset();
  }

  const picked = pickCaller(fake.state, request.headers.get('authorization'));

  if (!picked.isValid) {
    return picked.refusal;
  }

  return await answerGraphQL(
    { state: fake.state, caller: picked.caller },
    { method: request.method, path: new URL(request.url).pathname, text },
  );
}

// null for no body, and undefined for one that is not JSON.
function parseJSON(text: string): unknown {
  if (text === '') {
    return null;
  }

  try {
    const value: unknown = JSON.parse(text);

    return value;
  } catch {
    return undefined;
  }
}
