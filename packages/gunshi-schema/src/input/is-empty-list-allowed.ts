import { emptyListText } from '../constants.ts';
import type { FieldFlag } from '../types.ts';

export function isEmptyListAllowed(field: FieldFlag): boolean {
  const isChoice = field.type === 'string' && field.choices?.includes(emptyListText) === true;

  return field.repeated && !field.positional && !isChoice;
}
