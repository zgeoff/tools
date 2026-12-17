import type { PrSubcommand } from './types.ts';

export function isPrSubcommand(value: string | undefined): value is PrSubcommand {
  return value === 'create' || value === 'edit';
}
