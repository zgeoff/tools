// GitHub opens these routes to the issues permission and to the pull requests one.
export const issuesRead = { name: 'issues', orName: 'pull_requests', level: 'read' } as const;
export const issuesWrite = { name: 'issues', orName: 'pull_requests', level: 'write' } as const;
