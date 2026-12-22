import { http } from 'msw';
import type { RequestHandler } from 'msw';
import { isRoutedRequest } from '../graphql/is-routed-request.ts';
import { answerArrival } from './answer-arrival.ts';
import type { Fake } from './answer-request.ts';
import type { CompiledRoute } from './compile-routes.ts';
import type { Method } from './types.ts';

const methods = {
  GET: http.get,
  POST: http.post,
  PATCH: http.patch,
  PUT: http.put,
  DELETE: http.delete,
} satisfies Record<Method, unknown>;

// One msw handler per route, so a request that no route matches reaches no handler. The GraphQL
// handler passes on a request that names a field it does not know.
export function createHandlers(fake: Fake): readonly RequestHandler[] {
  const build = (base: string) => (compiled: CompiledRoute) => {
    const route = compiled.route;
    const source = compiled.pattern.source.slice(1, -1);

    const url = new RegExp(`^${RegExp.escape(base)}${source}(?:\\?.*)?$`, 'u');

    return methods[route.method](url, (info) => answerArrival(fake, info.request));
  };

  const origin = fake.state.settings.apiURL.origin;
  const graphqlURL = `${origin}${fake.bases.graphqlPath}`;

  const graphql = http.post(
    new RegExp(`^${RegExp.escape(graphqlURL)}(?:\\?.*)?$`, 'u'),
    async (info) => {
      const arrivedAt = fake.state.resets;

      const text = await info.request.clone().text();

      return isRoutedRequest(text) ? answerArrival(fake, info.request, arrivedAt) : undefined;
    },
  );

  return [
    graphql,
    ...fake.api.map(build(`${origin}${fake.bases.prefix}`)),
    ...fake.raw.map(build(fake.bases.rawBase)),
  ];
}
