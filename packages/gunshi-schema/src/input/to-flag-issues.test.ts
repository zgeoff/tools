import { expect, test } from 'bun:test';
import { buildGunshiFlags } from '../flags/build-gunshi-flags.ts';
import { toFlagIssues } from './to-flag-issues.ts';

test.each([
  {
    name: 'a top-level field as its flag, with no path',
    path: ['dueDate'],
    issue: { flag: '--due-date', message: 'Too late' },
  },
  {
    name: 'a path inside a field as its flag and the rest of the path',
    path: ['address', 'lines', 0],
    issue: { flag: '--address', path: ['lines', 0], message: 'Too late' },
  },
  {
    name: 'a positional field as its name in the usage line',
    path: ['shelf'],
    issue: { positional: 'shelf', message: 'Too late' },
  },
  {
    name: 'a path whose first key is no field as the whole path, with no flag',
    path: ['owner', 'name'],
    issue: { path: ['owner', 'name'], message: 'Too late' },
  },
  {
    name: 'a path whose first key is a list index as the whole path, with no flag',
    path: [0, 'shelf'],
    issue: { path: [0, 'shelf'], message: 'Too late' },
  },
  {
    name: 'a path of Standard Schema segments by the key of each',
    path: [{ key: 'address' }, { key: 'town' }],
    issue: { flag: '--address', path: ['town'], message: 'Too late' },
  },
  {
    name: 'a symbol key inside a field as its text',
    path: ['address', Symbol('town')],
    issue: { flag: '--address', path: ['Symbol(town)'], message: 'Too late' },
  },
  {
    name: 'a symbol whose text spells a field as the whole path, with no flag',
    path: [Symbol('section'), 'title'],
    issue: { path: ['Symbol(section)', 'title'], message: 'Too late' },
  },
  {
    name: 'a symbol in a Standard Schema segment whose text spells a field as the whole path',
    path: [{ key: Symbol('section') }, 'title'],
    issue: { path: ['Symbol(section)', 'title'], message: 'Too late' },
  },
  { name: 'an empty path with no flag and no path', path: [], issue: { message: 'Too late' } },
])('it gives $name', (row) => {
  const flags = buildGunshiFlags(
    {
      type: 'object',
      properties: {
        shelf: { type: 'string' },
        dueDate: { type: 'string' },
        address: { type: 'object' },
        'Symbol(section)': { type: 'string' },
      },
    },
    { positionals: ['shelf'] },
  );

  const issues = toFlagIssues(flags.fields, [{ path: row.path, message: 'Too late' }]);

  expect(issues).toStrictEqual([row.issue]);
});

test('it gives an issue with no path neither a flag nor a path', () => {
  const flags = buildGunshiFlags({ type: 'object', properties: { shelf: { type: 'string' } } });
  const issues = toFlagIssues(flags.fields, [{ message: 'Send an object.' }]);

  expect(issues).toStrictEqual([{ message: 'Send an object.' }]);
});
