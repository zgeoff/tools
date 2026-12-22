import { setTimeout } from 'node:timers/promises';

const longerThanAnyTestMs = 600_000;

// Rejects on the abort with the runtime's own error, whose cause is the signal's reason.
export async function waitUntilAborted(signal: AbortSignal): Promise<void> {
  await setTimeout(longerThanAnyTestMs, undefined, { signal });
}
