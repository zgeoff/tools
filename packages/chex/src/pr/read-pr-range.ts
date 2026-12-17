import type { RunProgram } from '../program/run-program.ts';
import { readCreateRange } from './read-create-range.ts';
import { readEditRange } from './read-edit-range.ts';
import type { PrFlags } from './types.ts';

export interface PrRangeOptions {
  readonly cwd: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly runProgram: RunProgram;
  readonly flags: PrFlags;
}

// The two ends of what the PR holds, as CI sees them, and what to tell the author about it.
export interface PrRange {
  readonly base: string;
  readonly head: string;
  readonly notices: readonly string[];
}

export function readPrRange(options: Readonly<PrRangeOptions>): PrRange {
  return options.flags.subcommand === 'create' ? readCreateRange(options) : readEditRange(options);
}
