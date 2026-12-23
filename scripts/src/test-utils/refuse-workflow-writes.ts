import type { FakeGitHub } from '@zgeoff/testing/github';

// Refuses a tree that writes a workflow to a token without the workflows permission, as GitHub does.
// The shared fake checks only the contents permission there.
export function refuseWorkflowWrites(github: FakeGitHub): void {
  github.intercept(async (request, answer) => {
    const text = await request.clone().text();
    const response = await answer();

    const bearer = (request.headers.get('authorization') ?? '').replace('Bearer ', '');

    const isWorkflowTree =
      request.method === 'POST' &&
      request.url.endsWith('/git/trees') &&
      text.includes('"path":".github/workflows/');

    const isAllowed = github.tokens.read(bearer)?.permissions?.['workflows'] === 'write';

    return response.ok && isWorkflowTree && !isAllowed
      ? Response.json({ message: 'Resource not accessible by integration' }, { status: 403 })
      : response;
  });
}
