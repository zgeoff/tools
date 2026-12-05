import { expect, test } from 'bun:test';
import { parseNameLeaksConfig } from './parse-name-leaks-config.ts';

test('it fills each optional field of a config with folders and names alone', () => {
  const parsed = parseNameLeaksConfig({ folders: ['packages/kettle'], names: ['teapot'] });

  expect(parsed).toStrictEqual({
    kind: 'parsed',
    config: {
      folders: ['packages/kettle'],
      names: ['teapot'],
      skip: [],
      plainWords: [],
      ignoredIdentifiers: [],
      exceptions: [],
      owned: {},
    },
  });
});

test('it drops a repeated name and the other keys of an exception', () => {
  const parsed = parseNameLeaksConfig({
    folders: ['packages/kettle'],
    names: ['teapot', 'urn', 'teapot'],
    exceptions: [{ where: 'packages/kettle', names: ['urn'], reason: 'the urn of a recipe' }],
  });

  expect(parsed).toStrictEqual({
    kind: 'parsed',
    config: {
      folders: ['packages/kettle'],
      names: ['teapot', 'urn'],
      skip: [],
      plainWords: [],
      ignoredIdentifiers: [],
      exceptions: [{ where: 'packages/kettle', names: ['urn'] }],
      owned: {},
    },
  });
});

test.each([
  { title: 'no object', config: null, reason: 'its default export is no object' },
  { title: 'no folders', config: { names: [] }, reason: 'folders is no list of strings' },
  {
    title: 'a name that is no string',
    config: { folders: [], names: [3] },
    reason: 'names is no list of strings',
  },
  {
    title: 'plain words that are no list',
    config: { folders: [], names: [], plainWords: 'brew' },
    reason: 'plainWords is no list of strings',
  },
  {
    title: 'an exception with no where',
    config: { folders: [], names: [], exceptions: [{ names: ['urn'] }] },
    reason: 'exceptions is no list of objects that each hold a where string and a names list',
  },
  {
    title: 'a sparse list of folders',
    config: { folders: Object.assign([], { length: 1 }), names: [] },
    reason: 'folders is no list of strings',
  },
  {
    title: 'null exceptions',
    config: { folders: [], names: [], exceptions: null },
    reason: 'exceptions is no list of objects that each hold a where string and a names list',
  },
  {
    title: 'an owned name whose paths are no list',
    config: { folders: [], names: [], owned: { spout: 'packages/kettle' } },
    reason: 'owned is no plain object whose values are lists of paths',
  },
  {
    title: 'null owned',
    config: { folders: [], names: [], owned: null },
    reason: 'owned is no plain object whose values are lists of paths',
  },
  {
    title: 'owned as a map',
    config: { folders: [], names: [], owned: new Map([['spout', ['packages/kettle']]]) },
    reason: 'owned is no plain object whose values are lists of paths',
  },
  {
    title: 'an exception with an empty where',
    config: { folders: ['src'], names: ['urn'], exceptions: [{ where: '', names: ['urn'] }] },
    reason: '"" is no path inside the repo',
  },
  {
    title: 'a folder outside the repo',
    config: { folders: ['../urn'], names: [] },
    reason: '"../urn" is no path inside the repo',
  },
])('it refuses a config with $title', (row) => {
  expect(parseNameLeaksConfig(row.config)).toStrictEqual({ kind: 'refused', reason: row.reason });
});

test('it writes each path as git lists it', () => {
  const parsed = parseNameLeaksConfig({
    folders: ['./packages/kettle/', '.'],
    names: ['teapot'],
    skip: ['./packages/kettle/src/names.ts'],
    exceptions: [{ where: 'packages/kettle/src/', names: ['teapot'] }],
    owned: { teapot: ['./packages/kettle/src/spout'] },
  });

  expect(parsed).toStrictEqual({
    kind: 'parsed',
    config: {
      folders: ['packages/kettle', '.'],
      names: ['teapot'],
      skip: ['packages/kettle/src/names.ts'],
      plainWords: [],
      ignoredIdentifiers: [],
      exceptions: [{ where: 'packages/kettle/src', names: ['teapot'] }],
      owned: { teapot: ['packages/kettle/src/spout'] },
    },
  });
});

test('it keeps __proto__ as an owned name', () => {
  const owned: unknown = JSON.parse('{"__proto__": ["src/proto"]}');
  const expectedOwned = Object.fromEntries([['__proto__', ['src/proto']]]);
  const parsed = parseNameLeaksConfig({ folders: ['src'], names: ['__proto__'], owned });

  expect(parsed).toStrictEqual({
    kind: 'parsed',
    config: {
      folders: ['src'],
      names: ['__proto__'],
      skip: [],
      plainWords: [],
      ignoredIdentifiers: [],
      exceptions: [],
      owned: expectedOwned,
    },
  });
});
