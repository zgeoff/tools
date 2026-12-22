import type { Route } from '../http/types.ts';
import { appRoutes } from './app-routes.ts';
import { checkRunRoutes } from './check-run-routes.ts';
import { contentRoutes } from './content-routes.ts';
import { gitObjectRoutes } from './git-object-routes.ts';
import { historyRoutes } from './history-routes.ts';
import { pullRoutes } from './pull-routes.ts';
import { refRoutes } from './ref-routes.ts';
import { repoRoutes } from './repo-routes.ts';

// In matching order: a path with a fixed tail comes before the one that would swallow it.
export const apiRoutes: readonly Route[] = [
  ...appRoutes,
  ...repoRoutes,
  ...historyRoutes,
  ...checkRunRoutes,
  ...refRoutes,
  ...gitObjectRoutes,
  ...contentRoutes,
  ...pullRoutes,
];
