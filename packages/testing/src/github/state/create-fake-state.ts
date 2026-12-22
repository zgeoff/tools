import type { FakeSettings, FakeState } from './types.ts';

export function createFakeState(settings: FakeSettings): FakeState {
  return {
    settings,
    apps: new Map(),
    users: new Map(),
    installations: new Map(),
    tokens: new Map(),
    repos: new Map(),
    collaborators: new Map(),
    blobs: new Map(),
    trees: new Map(),
    uploads: new Map(),
    commits: new Map(),
    branches: new Map(),
    branchRules: new Map(),
    pulls: new Map(),
    checkRuns: new Map(),
    statuses: new Map(),
    issues: new Map(),
    issueComments: new Map(),
    reviews: new Map(),
    reviewComments: new Map(),
    reviewThreads: new Map(),
    releases: new Map(),
    workflowRuns: new Map(),
    deliveries: new Map(),
    counters: new Map(),
    requests: [],
    interceptors: [],
    resets: 0,
  };
}
