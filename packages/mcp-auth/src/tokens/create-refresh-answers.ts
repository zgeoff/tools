import type { Clock } from '../types.ts';

// Sessions that share one sign-in each refresh the token they hold, moments apart. For this long, a
// second refresh with a replaced token gets the first one's answer.
const REFRESH_REUSE_SECONDS = 60;

interface RefreshAnswer {
  readonly requestKey: string;
  readonly status: number;
  readonly headers: [string, string][];
  readonly body: string;
  readonly expiresAtMs: number;
}

export interface RefreshAnswers {
  // Takes the place of an earlier answer to the same token.
  readonly writeAnswer: (
    tokenHash: string,
    requestKey: string,
    response: Response,
  ) => Promise<void>;

  // Null when the answer is past its time, or when the request asks for something else.
  readonly findAnswer: (tokenHash: string, requestKey: string) => Response | null;
}

// An answer holds live tokens, so it stays in memory, and a restart forgets it.
export function createRefreshAnswers(clock: Clock): RefreshAnswers {
  const answers = new Map<string, RefreshAnswer>();

  const removeExpired = (): void => {
    const now = clock.now();

    for (const [tokenHash, answer] of answers) {
      if (answer.expiresAtMs <= now) {
        answers.delete(tokenHash);
      }
    }
  };

  return {
    writeAnswer: async (tokenHash, requestKey, response) => {
      const body = await response.clone().text();

      removeExpired();

      answers.set(tokenHash, {
        requestKey,
        status: response.status,
        headers: [...response.headers.entries()],
        body,
        expiresAtMs: clock.now() + REFRESH_REUSE_SECONDS * 1000,
      });
    },
    findAnswer: (tokenHash, requestKey) => {
      const answer = answers.get(tokenHash);

      if (answer === undefined) {
        return null;
      }

      if (answer.expiresAtMs <= clock.now()) {
        answers.delete(tokenHash);

        return null;
      }

      return answer.requestKey === requestKey
        ? new Response(answer.body, { status: answer.status, headers: answer.headers })
        : null;
    },
  };
}
