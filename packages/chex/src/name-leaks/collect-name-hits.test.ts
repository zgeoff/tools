// oxlint-disable eslint/no-template-curly-in-string -- the sources are code under test, with template substitutions
import { expect, test } from 'bun:test';
import { parseSync } from 'oxc-parser';
import { collectNameHits } from './collect-name-hits.ts';

function setupTest() {
  return {
    readHits: (source: string, names: readonly string[]) =>
      collectNameHits(parseSync('source.tsx', source).program, names, {
        plainWords: ['brew', 'steam'],
        ignoredIdentifiers: ['searchParams', 'codePointAt'],
      }),
  };
}

test.each<{ title: string; source: string; hits: string[] }>([
  { title: 'the first word of an identifier', source: 'const kettleLid = 1;', hits: ['kettle'] },
  { title: 'the first word of a type name', source: 'type TeaPort = string;', hits: ['tea'] },
  {
    title: 'the first word of a snake case identifier',
    source: 'const brew_stop = 1;',
    hits: ['brew'],
  },
  { title: 'an identifier that is the name alone', source: 'const kettle = 1;', hits: ['kettle'] },
  {
    title: 'the code of a template substitution',
    source: 'const text = `a ${kettleLid} b`;',
    hits: ['kettle'],
  },
  {
    title: 'the text of a template after a substitution',
    source: 'const text = `${prefix}brew`;',
    hits: ['brew'],
  },
  { title: 'a string literal', source: "const kind = 'brew';", hits: ['brew'] },
  { title: 'a template literal', source: 'const kind = `steam`;', hits: ['steam'] },
  { title: 'a name with a hyphen', source: "const kind = 'pot-copper';", hits: ['pot-copper'] },
  { title: 'a snake case literal', source: "const kind = 'pot_copper';", hits: ['pot-copper'] },
  { title: 'the first word of a JSX tag', source: 'const view = <KettleLid />;', hits: ['kettle'] },
  {
    title: 'the first word of a private identifier',
    source: 'class Pot { #kettleLid = 1; }',
    hits: ['kettle'],
  },
  { title: 'a template literal type', source: 'type Kind = `brew`;', hits: ['brew'] },
  {
    title: 'a member of a union in an indexed access type',
    source: "type Kind = Pot['kettle' | 'lid'];",
    hits: ['kettle'],
  },
  {
    title: 'the text of a template with a substitution as an element access key',
    source: 'const kind = pot[`${prefix}brew`];',
    hits: ['brew'],
  },
])('it finds a name that is $title', (row) => {
  const ctx = setupTest();
  const found = ctx.readHits(row.source, ['kettle', 'tea', 'brew', 'steam', 'pot-copper']);

  expect(found).toStrictEqual(row.hits);
});

test.each([
  { title: 'a line comment', source: '// kettle calls this' },
  { title: 'a block comment', source: '/* the tea proxy */ const a = 1;' },
  { title: 'a word of a string', source: "const text = 'the kettle lid';" },
  { title: 'the last word of an identifier', source: 'const readKettle = 1;' },
  { title: 'the body of a regex literal', source: 'const pattern = /kettleLid/u;' },
  { title: 'the text of a JSX element', source: 'const view = <p>kettleLid</p>;' },
  {
    title: 'a regex literal after an if condition',
    source: 'if (ready) /kettleLid/.test(text);',
  },
  {
    title: 'the text of a JSX element after an expression container',
    source: 'const view = <p>{value}kettleLid</p>;',
  },
  { title: 'the text of a template', source: 'const text = `the ${a} kettle lid`;' },
  { title: 'a division before a comment', source: 'const half = total / 2; // kettle' },
  { title: 'the operand of in', source: "const has = 'kettle' in error;" },
  { title: 'a template as the operand of in', source: 'const has = `kettle` in error;' },
  { title: 'the key of an indexed access type', source: "type Kind = Pot['kettle'];" },
  { title: 'a template key of an indexed access type', source: 'type Kind = Pot[`kettle`];' },
  { title: 'the key of an element access', source: "const kind = pot['tea'];" },
  { title: 'a template key of an element access', source: 'const kind = pot?.[`tea`];' },
  { title: 'a comment marker inside a string', source: "const url = 'https://x.test'; // kettle" },
])('it leaves out a name that is only $title', (row) => {
  const ctx = setupTest();
  const found = ctx.readHits(row.source, ['kettle', 'tea']);

  expect(found).toStrictEqual([]);
});

test('it leaves out a plain word that is a whole identifier', () => {
  const ctx = setupTest();
  const found = ctx.readHits('const brew = error.code;', ['brew']);

  expect(found).toStrictEqual([]);
});

test.each([
  { title: 'the keyword of a class constructor', source: 'class Pot { constructor() {} }' },
  { title: 'the keyword of import.meta', source: 'const dir = import.meta.dir;' },
])('it leaves out $title', (row) => {
  const ctx = setupTest();
  const found = ctx.readHits(row.source, ['constructor', 'import']);

  expect(found).toStrictEqual([]);
});

test.each(['text.searchParams', 'text.codePointAt(0)'])(
  'it leaves out the ignored identifier in %s',
  (source) => {
    const ctx = setupTest();
    const found = ctx.readHits(source, ['search', 'code']);

    expect(found).toStrictEqual([]);
  },
);
