import type { Route } from '../http/types.ts';
import { appRoutes } from './app-routes.ts';
import { archiveRoutes } from './archive-routes.ts';
import { checkRunRoutes } from './check-run-routes.ts';
import { contentRoutes } from './content-routes.ts';
import { deliveryRoutes } from './delivery-routes.ts';
import { gitObjectRoutes } from './git-object-routes.ts';
import { historyRoutes } from './history-routes.ts';
import { issueCommentRoutes } from './issue-comment-routes.ts';
import { issueRoutes } from './issue-routes.ts';
import { pullRoutes } from './pull-routes.ts';
import { refRoutes } from './ref-routes.ts';
import { releaseRoutes } from './release-routes.ts';
import { repoRoutes } from './repo-routes.ts';
import { reviewRoutes } from './review-routes.ts';
import { workflowRunRoutes } from './workflow-run-routes.ts';

// In matching order: a path with a fixed tail comes before the one that would swallow it.
export const apiRoutes: readonly Route[] = [
  ...appRoutes,
  ...repoRoutes,
  ...archiveRoutes,
  ...historyRoutes,
  ...checkRunRoutes,
  ...refRoutes,
  ...gitObjectRoutes,
  ...contentRoutes,
  ...pullRoutes,
  ...reviewRoutes,
  ...issueRoutes,
  ...issueCommentRoutes,
  ...releaseRoutes,
  ...workflowRunRoutes,
  ...deliveryRoutes,
];
