import { http } from 'msw';
import type { RequestHandler } from 'msw';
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

// One msw handler per route, so a request that no route matches reaches no handler.
export function buildHandlers(fake: Fake): readonly RequestHandler[] {
  const build = (base: string) => (compiled: CompiledRoute) => {
    const route = compiled.route;
    const source = compiled.pattern.source.slice(1, -1);

    const url = new RegExp(`^${RegExp.escape(base)}${source}(?:\\?.*)?$`, 'u');

    return methods[route.method](url, (info) => answerArrival(fake, info.request));
  };

  const apiBase = `${fake.state.settings.apiURL.origin}${fake.bases.prefix}`;

  return [...fake.api.map(build(apiBase)), ...fake.raw.map(build(fake.bases.rawBase))];
}
