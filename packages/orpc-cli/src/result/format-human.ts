import { isRecord } from '@zgeoff/std';

// Each top-level field as `key: value`, one per line, and any output that is no object as JSON.
export function formatHuman(output: unknown): string {
  if (!isRecord(output)) {
    return JSON.stringify(output ?? null);
  }

  return Object.entries(output)
    .map(([key, value]) => `${key}: ${typeof value === 'string' ? value : JSON.stringify(value)}`)
    .join('\n');
}
