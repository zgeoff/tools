import { toSettledResult } from '@zgeoff/std';

// Runs the jobs of one key one after another, whether or not the one before succeeded.
export async function runInTurn<Key, Result>(
  turns: Map<Key, Promise<unknown>>,
  key: Key,
  job: () => Promise<Result>,
): Promise<Result> {
  const before = turns.get(key);

  const turn = (async () => {
    if (before !== undefined) {
      await toSettledResult(before);
    }

    return job();
  })();

  turns.set(key, turn);

  try {
    return await turn;
  } finally {
    if (turns.get(key) === turn) {
      turns.delete(key);
    }
  }
}
