import { toTimestamp } from './to-timestamp.ts';

// As a timestamp, keeping the null or undefined that stands for no time.
export function toOptionalTimestamp(time: string | null | undefined): string | null | undefined {
  return time === null || time === undefined ? time : toTimestamp(time);
}
