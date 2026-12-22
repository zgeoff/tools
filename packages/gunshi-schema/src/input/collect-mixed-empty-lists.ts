import { emptyListText } from '../constants.ts';
import type { GunshiFlags } from '../types.ts';
import type { GivenFlag } from './collect-given-flags.ts';
import { isEmptyListAllowed } from './is-empty-list-allowed.ts';

export function collectMixedEmptyLists(
  flags: GunshiFlags,
  given: readonly GivenFlag[],
): readonly GivenFlag[] {
  return flags.fields.flatMap((field) => {
    const type = flags.args[field.flag]?.type;

    if (!isEmptyListAllowed(field) || (type !== 'number' && type !== 'enum')) {
      return [];
    }

    const uses = given.filter((flag) => flag.name === field.flag);

    return uses.length > 1 ? uses.filter((flag) => flag.text === emptyListText) : [];
  });
}
