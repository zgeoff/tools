import type { FakeGitHub } from '@zgeoff/testing/github';

// Answers each request to the endpoint with the status, where GitHub would have accepted it. A
// request that GitHub refuses keeps its refusal. An endpoint is a method and a path, such as
// 'GET /repos/example/a'.
export function stageFailure(github: FakeGitHub, endpoint: string, status: number): void {
  github.intercept(async (request, answer) => {
    const response = await answer();

    const isStaged = endpoint === `${request.method} ${new URL(request.url).pathname}`;

    return isStaged && response.ok ? new Response(null, { status }) : response;
  });
}
