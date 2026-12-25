import { systemClock } from '@zgeoff/std';
import { startStubServer } from '../server/start-stub-server.ts';
import { answerArrival } from './http/answer-arrival.ts';
import type { Fake } from './http/answer-request.ts';
import { buildBases } from './http/build-bases.ts';
import { compileRoutes } from './http/compile-routes.ts';
import { createHandlers } from './http/create-handlers.ts';
import { createActivityRecords } from './records/activity/create-activity-records.ts';
import { createAccountRecords } from './records/create-account-records.ts';
import { createCheckRecords } from './records/create-check-records.ts';
import { createCommitRecords } from './records/create-commit-records.ts';
import { createPullRecords } from './records/create-pull-records.ts';
import { createRepoRecords } from './records/create-repo-records.ts';
import { createTagRecords } from './records/create-tag-records.ts';
import { createIssueRecords } from './records/issues/create-issue-records.ts';
import { createReviewRecords } from './records/reviews/create-review-records.ts';
import { apiRoutes } from './routes/api-routes.ts';
import { codeloadRoutes } from './routes/codeload-routes.ts';
import { rawRoutes } from './routes/raw-routes.ts';
import { createFakeState } from './state/create-fake-state.ts';
import { removeFakeRecords } from './state/remove-fake-records.ts';
import type { FakeGitHub, FakeGitHubOptions } from './types.ts';

// A small GitHub with its own state: seed it, point a client at it, and read back what changed.
export function createFakeGitHub(options: FakeGitHubOptions = {}): FakeGitHub {
  const apiURL = new URL(options.apiURL ?? 'https://api.github.com');

  const clock = options.clock ?? systemClock;

  const state = createFakeState({
    apiURL,
    now: () => clock.now(),
    maxPageSize: options.maxPageSize ?? 100,
    maxTreeEntries: options.maxTreeEntries ?? 100_000,
  });

  const fake: Fake = {
    state,
    bases: buildBases(apiURL),
    api: compileRoutes(apiRoutes),
    raw: compileRoutes(rawRoutes),
    codeload: compileRoutes(codeloadRoutes),
  };

  return {
    ...createAccountRecords(state),
    ...createRepoRecords(state),
    ...createCheckRecords(state),
    ...createIssueRecords(state),
    ...createReviewRecords(state),
    ...createActivityRecords(state),
    commits: createCommitRecords(state),
    tags: createTagRecords(state),
    pulls: createPullRecords(state),
    handlers: createHandlers(fake),
    startServer: (serverOptions) =>
      startStubServer((request) => answerArrival(fake, request), serverOptions),
    requests: state.requests,
    intercept: (handle) => {
      state.interceptors.push(handle);
    },
    reset: () => {
      removeFakeRecords(state);
    },
  };
}
