// Every process that rig starts gets this variable, so a repo's test preload can tell a run that
// rig started from a bare `bun test`.
export const RIG_TEST_RUN_MARKER = 'RIG_TEST_RUN';
