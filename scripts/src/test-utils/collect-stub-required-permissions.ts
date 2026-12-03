export interface StubPermissionCall {
  readonly method: string;

  // The path after /repos/owner/name for a repo call, or the GraphQL query text.
  readonly target: string;
  readonly text: string;
}

const workflowFolder = '.github/workflows/';

// The write permissions that GitHub asks of a token for the call. A read asks for none here, since
// every token the run mints can read.
export function collectStubRequiredPermissions(call: Readonly<StubPermissionCall>): string[] {
  if (call.target.includes('updateRefs')) {
    return ['contents'];
  }

  if (call.target.includes('PullRequestAutoMerge')) {
    return ['pull_requests'];
  }

  if (call.method === 'GET') {
    return [];
  }

  if (call.target.startsWith('/pulls')) {
    return ['pull_requests'];
  }

  if (call.target === '/git/trees' && call.text.includes(`"path":"${workflowFolder}`)) {
    return ['contents', 'workflows'];
  }

  return call.target.startsWith('/git/') ? ['contents'] : [];
}
