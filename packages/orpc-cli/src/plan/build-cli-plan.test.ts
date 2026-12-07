import { expect, test } from 'bun:test';
import { libraryContract } from '../test-utils/library-contract.ts';
import type { PlanOverride } from '../types.ts';
import { buildCLIPlan } from './build-cli-plan.ts';

test.each<{ fault: string; override: PlanOverride; message: RegExp }>([
  {
    fault: 'a hidden of false',
    override: { hidden: false },
    message: /The override of `book\.remove` sets `hidden` to false: `hidden` takes only `true`/v,
  },
  {
    fault: 'a hidden of the text true',
    override: { hidden: 'true' },
    message: /The override of `book\.remove` sets `hidden` to "true": `hidden` takes only `true`/v,
  },
  {
    fault: 'a hidden of null',
    override: { hidden: null },
    message: /The override of `book\.remove` sets `hidden` to null: `hidden` takes only `true`/v,
  },
  {
    fault: 'a hidden beside a command',
    override: { hidden: true, command: ['books', 'drop'] },
    message: /The override of `book\.remove` is hidden and sets `command`/v,
  },
  {
    fault: 'a hidden beside positionals',
    override: { hidden: true, positionals: ['book'] },
    message: /The override of `book\.remove` is hidden and sets `positionals`/v,
  },
])('it throws for an override with $fault, which the types of a config refuse', (row) => {
  const config = {
    name: 'library',
    contract: libraryContract,
    overrides: { 'book.remove': row.override },
  };

  expect(() => buildCLIPlan(config)).toThrowWithMessage(Error, row.message);
});
