// The workflows of zgeoff/tools whose jobs run in the release environment. A job that calls one is
// a release job, whatever its condition, because a caller can't set an environment itself.
export const sharedReleaseWorkflowFiles: readonly string[] = [
  'npm-publish.yml',
  'release-assets.yml',
];
