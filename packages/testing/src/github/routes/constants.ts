// GitHub opens the comment routes to the issues permission and to the pull requests one.
export const issueCommentsRead = {
  name: 'issues',
  orName: 'pull_requests',
  level: 'read',
} as const;

export const issueCommentsWrite = {
  name: 'issues',
  orName: 'pull_requests',
  level: 'write',
} as const;
