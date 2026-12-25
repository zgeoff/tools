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
  readonly codeload: readonly CompiledRoute[];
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

  const target = pickRouteSet(fake, url);
  const prefix = target.prefix;

  // A request outside the prefix matches no route.
  const path = url.pathname.startsWith(`${prefix}/`) ? url.pathname.slice(prefix.length) : '';

  const found = target.routes.find(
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
    codeloadBase: pickCodeloadBase(fake, url),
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

  return answerGraphQL(
    { state: fake.state, caller: picked.caller },
    { method: request.method, path: new URL(request.url).pathname, text },
  );
}

// The loopback server has one origin, so there the archives are below this path.
const serverCodeloadPrefix = '/_codeload';

interface RouteSet {
  readonly routes: readonly CompiledRoute[];

  // What comes before a route's path in the URL.
  readonly prefix: string;
}

// The routes of the host that the request is for.
function pickRouteSet(fake: Fake, url: URL): RouteSet {
  const address = `${url.origin}${url.pathname}`;
  const bases = fake.bases;

  if (address.startsWith(`${bases.rawBase}/`)) {
    return { routes: fake.raw, prefix: new URL(bases.rawBase).pathname.replace(/\/$/u, '') };
  }

  const codeloadPrefix = address.startsWith(`${bases.codeloadBase}/`)
    ? new URL(bases.codeloadBase).pathname.replace(/\/$/u, '')
    : serverCodeloadPrefix;

  // An API address may have the path of codeload, so there a path that names an archive is one only
  // when no API route has it.
  const isArchive =
    !isSharedAPIPath(fake, url) &&
    url.pathname.startsWith(`${codeloadPrefix}/`) &&
    fake.codeload.some((compiled) =>
      compiled.pattern.test(url.pathname.slice(codeloadPrefix.length)),
    );

  return isArchive
    ? { routes: fake.codeload, prefix: codeloadPrefix }
    : { routes: fake.api, prefix: bases.prefix };
}

// Whether an API route has the path, on an origin that the API and the archives share.
function isSharedAPIPath(fake: Fake, url: URL): boolean {
  const prefix = fake.bases.prefix;

  return (
    url.origin !== 'https://codeload.github.com' &&
    url.pathname.startsWith(`${prefix}/`) &&
    fake.api.some((compiled) => compiled.pattern.test(url.pathname.slice(prefix.length)))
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

// A request that came to another origin than the API's address came to the server, which answers
// for the archives itself.
function pickCodeloadBase(fake: Fake, url: URL): string {
  return url.origin === fake.state.settings.apiURL.origin
    ? fake.bases.codeloadBase
    : `${url.origin}${serverCodeloadPrefix}`;
}
