import { match } from 'ts-pattern';
import type { GunshiFlags } from '../types.ts';

// gunshi refuses an empty word for every flag but a plain string, and the flag of a file takes a
// path, so only a string field's own flag gets the hint to pass an empty value.
export function formatMissingValue(flags: GunshiFlags, name: string): string {
  const schema = flags.args[name];
  const takesEmpty = flags.fields.some((field) => field.flag === name && field.type === 'string');

  return match(schema?.type)
    .with('number', () => 'Give it a number.')
    .with('enum', () => {
      const choices = (schema?.choices ?? []).map((choice) => JSON.stringify(choice)).join(', ');

      return `Give it one of ${choices}.`;
    })
    .with('string', () =>
      takesEmpty
        ? "Give it a value. Write `''` after it to pass an empty value."
        : 'Give it a value.',
    )
    .with('boolean', 'positional', 'custom', undefined, () => 'Give it a value.')
    .exhaustive();
}
