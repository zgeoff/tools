import type { NameLeaksConfig } from '../name-leaks/types.ts';

// The default export of chex.config.ts at the repo root: one key per check that reads config. A
// repo leaves out the key of each check it doesn't run.
export interface ChexConfig {
  readonly nameLeaks?: NameLeaksConfig;
}
