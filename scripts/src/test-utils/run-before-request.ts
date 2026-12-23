import type { FakeGitHub } from '@zgeoff/testing/github';

// Runs the act once, as the first request to the endpoint arrives and before GitHub answers it. An
// endpoint is a method and a path, such as 'POST /graphql'.
export function runBeforeRequest(github: FakeGitHub, endpoint: string, act: () => void): void {
  let hasRun = false;

  github.intercept((request, answer) => {
    if (!hasRun && endpoint === `${request.method} ${new URL(request.url).pathname}`) {
      hasRun = true;

      act();
    }

    return answer();
  });
}
