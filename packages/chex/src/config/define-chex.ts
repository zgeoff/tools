import type { ChexConfig } from './types.ts';

// Types the default export of chex.config.ts, and returns it unchanged.
export function defineChex(config: ChexConfig): ChexConfig {
  return config;
}
