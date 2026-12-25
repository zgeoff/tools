import { http } from 'msw';
import type { RequestHandler } from 'msw';
import { isRoutedRequest } from '../graphql/is-routed-request.ts';
import { addArrival } from './add-arrival.ts';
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
      const resets = fake.state.resets;
      const requests = fake.state.requests;
      const recorded = addArrival(requests, info.request);

      const text = await info.request.clone().text();

      const isRouted = isRoutedRequest(text);

      // A request the fake passes on leaves no trace. A reset may have dropped its entry already.
      const at = isRouted ? -1 : requests.indexOf(recorded);

      if (at !== -1) {
        requests.splice(at, 1);
      }

      return isRouted ? answerArrival(fake, info.request, { resets, recorded }) : undefined;
    },
  );

  return [
    graphql,
    ...fake.api.map(build(`${origin}${fake.bases.prefix}`)),
    ...fake.raw.map(build(fake.bases.rawBase)),
    ...fake.codeload.map(build(fake.bases.codeloadBase)),
  ];
}
