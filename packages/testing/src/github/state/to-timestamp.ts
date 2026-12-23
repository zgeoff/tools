import { formatTimestamp } from './format-timestamp.ts';

// A seeded time in the one form the fake stores, so that strings sort by the instant. Throws for a
// string that is no time.
export function toTimestamp(time: string): string {
  return formatTimestamp(Date.parse(time));
}
