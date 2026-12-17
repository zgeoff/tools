import { expect, test } from 'bun:test';
import { parsePrFlags } from './parse-pr-flags.ts';

test.each([
  { form: '--title x', args: ['--title', 'feat: x'], title: 'feat: x' },
  { form: '--title=x', args: ['--title=feat: x'], title: 'feat: x' },
  { form: '-t x', args: ['-t', 'feat: x'], title: 'feat: x' },
  { form: '-t=x', args: ['-t=feat: x'], title: 'feat: x' },
  { form: '-tx', args: ['-tfeat: x'], title: 'feat: x' },
  { form: 'the last of two', args: ['-t', 'feat: a', '--title', 'feat: x'], title: 'feat: x' },
])('it reads the title from $form', (row) => {
  expect(parsePrFlags('create', row.args).title).toBe(row.title);
});

test.each([
  { form: '--body text', args: ['--body', 'hi'], body: { kind: 'text', text: 'hi' } },
  { form: '--body=text', args: ['--body=hi'], body: { kind: 'text', text: 'hi' } },
  { form: '-b text', args: ['-b', 'hi'], body: { kind: 'text', text: 'hi' } },
  { form: '--body-file path', args: ['--body-file', 'a.md'], body: { kind: 'file', path: 'a.md' } },
  { form: '--body-file=path', args: ['--body-file=a.md'], body: { kind: 'file', path: 'a.md' } },
  { form: '-F path', args: ['-F', 'a.md'], body: { kind: 'file', path: 'a.md' } },
  { form: '-Fpath', args: ['-Fa.md'], body: { kind: 'file', path: 'a.md' } },
  { form: '--body-file -', args: ['--body-file', '-'], body: { kind: 'stdin' } },
  { form: '-F -', args: ['-F', '-'], body: { kind: 'stdin' } },
  { form: 'nothing', args: ['--draft'], body: undefined },
])('it reads the body from $form', (row) => {
  expect(parsePrFlags('create', row.args).body).toStrictEqual(row.body);
});

test('it reads the base, head and repo in each form', () => {
  const flags = parsePrFlags('create', ['-B', 'main', '--head=feat-x', '-R', 'owner/repo']);

  expect({ base: flags.base, head: flags.head, repo: flags.repo }).toStrictEqual({
    base: 'main',
    head: 'feat-x',
    repo: 'owner/repo',
  });
});

test.each([
  { form: '--fill', args: ['--fill'], names: ['fill'] },
  { form: '-f', args: ['-f'], names: ['fill'] },
  { form: '-fw bundled', args: ['-fw'], names: ['fill', 'web'] },
  { form: '--fill-first', args: ['--fill-first'], names: ['fill-first'] },
  { form: '--fill-verbose', args: ['--fill-verbose'], names: ['fill-verbose'] },
  { form: '--web', args: ['-w'], names: ['web'] },
  { form: '--editor', args: ['-e'], names: ['editor'] },
  { form: '--template', args: ['--template', 't.md'], names: ['template'] },
  { form: '-T', args: ['-T', 't.md'], names: ['template'] },
  { form: '--recover', args: ['--recover', 'abc'], names: ['recover'] },
  { form: 'none of them', args: ['--draft', '-d'], names: [] },
])('it lists $form of a create as leaving the text out', (row) => {
  expect(parsePrFlags('create', row.args).textless).toStrictEqual(row.names);
});

test('it takes the value of a flag it does not check as no title, body or PR', () => {
  const flags = parsePrFlags('create', ['--label', '--title', '-r', 'someone', '-t', 'feat: x']);

  expect({ title: flags.title, target: flags.target }).toStrictEqual({
    title: 'feat: x',
    target: undefined,
  });
});

test('it reads the PR that an edit names', () => {
  const flags = parsePrFlags('edit', ['12', '--add-label', 'bug']);

  expect({ target: flags.target, title: flags.title, body: flags.body }).toStrictEqual({
    target: '12',
    title: undefined,
    body: undefined,
  });
});

test('it reads the PR that an edit names after the flags', () => {
  expect(parsePrFlags('edit', ['--add-label', 'bug', '-t', 'fix: x', 'my-branch']).target).toBe(
    'my-branch',
  );
});

test.each([
  { form: '--fill=false', args: ['--fill=false'] },
  { form: '-f=false', args: ['-f=false'] },
  { form: '-d=false --fill=0', args: ['-d=false', '--fill=0'] },
  { form: '-f --fill=false', args: ['-f', '--fill=false'] },
  { form: '--fill -f=false', args: ['--fill', '-f=false'] },
])('it reads $form as a switch that is off', (row) => {
  expect(parsePrFlags('create', row.args).textless).toStrictEqual([]);
});

test('it reads --fill=true as a switch that is on', () => {
  expect(parsePrFlags('create', ['--fill=true']).textless).toStrictEqual(['fill']);
});

test.each([['--help'], ['-h']])('it reads %s as a request for help', (flag) => {
  expect(parsePrFlags('create', [flag]).help).toBe(true);
});

test.each([
  { form: 'a body then a body file', args: ['-b', 'inline', '-F', 'a.md'] },
  { form: 'a body file then a body', args: ['-F', 'a.md', '-b', 'inline'] },
])('it reads the body file over the body for $form', (row) => {
  expect(parsePrFlags('create', row.args).body).toStrictEqual({ kind: 'file', path: 'a.md' });
});

test.each([['/dev/stdin'], ['/dev/fd/0'], ['/proc/self/fd/0']])(
  'it reads --body-file %s as standard input',
  (path) => {
    expect(parsePrFlags('create', ['--body-file', path]).body).toStrictEqual({ kind: 'stdin' });
  },
);

test('it reads standard input over a body when a body follows `-F -`', () => {
  expect(parsePrFlags('create', ['-F', '-', '-b', 'inline']).body).toStrictEqual({
    kind: 'stdin',
  });
});

test('it reads the body over a body file with an empty path', () => {
  expect(parsePrFlags('create', ['--body-file=', '-b', 'inline']).body).toStrictEqual({
    kind: 'text',
    text: 'inline',
  });
});

test('it leaves the fill flags of a create alone on an edit', () => {
  expect(parsePrFlags('edit', ['12', '--fill']).textless).toStrictEqual([]);
});
