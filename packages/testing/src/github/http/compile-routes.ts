import { buildRoutePattern } from './build-route-pattern.ts';
import type { Route } from './types.ts';

export interface CompiledRoute {
  readonly route: Route;
  readonly pattern: RegExp;
}

export function compileRoutes(routes: readonly Route[]): readonly CompiledRoute[] {
  return routes.map((route) => ({ route, pattern: buildRoutePattern(route.path) }));
}
