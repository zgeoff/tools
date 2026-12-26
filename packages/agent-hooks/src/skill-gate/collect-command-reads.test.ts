import { expect, test } from 'bun:test';
import { collectCommandReads } from './collect-command-reads.ts';

test('it resolves the files that each reader in a pipeline or list opens', () => {
  expect(
    collectCommandReads(
      'cat a.md; head -n 5 /abs/b.md | less; sed -n 1,9p c.md; nl d.md; tail -20 e.md; bat f.md',
      '/repo',
      null,
    ),
  ).toStrictEqual([
    '/repo/a.md',
    '/repo/5',
    '/abs/b.md',
    '/repo/1,9p',
    '/repo/c.md',
    '/repo/d.md',
    '/repo/e.md',
    '/repo/f.md',
  ]);
});

test('it counts a file read through an input redirect', () => {
  expect(collectCommandReads('cat < notes.md', '/repo', null)).toStrictEqual(['/repo/notes.md']);
});

test('it counts neither a sed that rewrites nor a program that is not a reader', () => {
  expect(
    collectCommandReads('sed -i s/a/b/ a.md; grep x b.md; echo $(cat c.md)', '/repo', null),
  ).toStrictEqual([]);
});

test('it counts a read after a command that cannot fail but not one that may never run', () => {
  expect(collectCommandReads('cd /repo && cat a.md', '/repo', null)).toStrictEqual(['/repo/a.md']);

  expect(
    collectCommandReads(
      'false && cat a.md; test -f x || cat b.md; grep y z && cat c.md',
      '/repo',
      null,
    ),
  ).toStrictEqual([]);
});

test('it resolves a read against the directory a cd moved to, and restores it after a subshell', () => {
  expect(
    collectCommandReads(
      'cd src && cat ../.claude/skills/testing/SKILL.md; (cd docs && cat a.md); cat b.md',
      '/repo',
      null,
    ),
  ).toStrictEqual([
    '/repo/.claude/skills/testing/SKILL.md',
    '/repo/src/docs/a.md',
    '/repo/src/b.md',
  ]);
});

test('it counts no read after a cd to a directory it cannot resolve', () => {
  expect(collectCommandReads('cd "$DIR" && cat a.md', '/repo', null)).toStrictEqual([]);
});

test('it keeps a guard set outside a subshell active past a separator inside it', () => {
  expect(
    collectCommandReads('false && (echo skipped; cat a.md); true', '/repo', null),
  ).toStrictEqual([]);

  expect(collectCommandReads('cd /repo && (echo ok; cat a.md)', '/repo', null)).toStrictEqual([
    '/repo/a.md',
  ]);

  expect(collectCommandReads('false && (echo x); cat b.md', '/repo', null)).toStrictEqual([
    '/repo/b.md',
  ]);
});

test('it resolves a read that starts with ~/ against the home folder', () => {
  expect(
    collectCommandReads('cat ~/.agents/skills/fern/SKILL.md', '/repo', '/home/kit'),
  ).toStrictEqual(['/home/kit/.agents/skills/fern/SKILL.md']);
});

test.each([
  ['with no home folder', 'cat ~/.agents/skills/fern/SKILL.md', null],
  ['for another user', 'cat ~kit/.agents/skills/fern/SKILL.md', '/home/kit'],
  ['with a glob', 'cat ~/.agents/skills/*/SKILL.md', '/home/kit'],
])('it counts no home read %s', (_, command, homeDir) => {
  expect(collectCommandReads(command, '/repo', homeDir)).toStrictEqual([]);
});

test('it resolves a quoted ~/ against the working folder, as the shell does', () => {
  expect(
    collectCommandReads("cat '~/.agents/skills/fern/SKILL.md'", '/repo', '/home/kit'),
  ).toStrictEqual(['/repo/~/.agents/skills/fern/SKILL.md']);
});

test.each([
  'cat "$CODEX_HOME/skills/testing/SKILL.md"',
  `head \${CODEX_HOME}/skills/testing/SKILL.md`,
  `cat < "\${CODEX_HOME}"/skills/testing/SKILL.md`,
  'cat $CODEX_HOME/skills/testing/SKILL.md',
  'cat $CODEX_HOME"/skills/testing/SKILL.md"',
])('it resolves a Codex skill read in %s', (command) => {
  expect(collectCommandReads(command, '/repo', null, '/cloud')).toStrictEqual([
    '/cloud/skills/testing/SKILL.md',
  ]);
});

test.each([
  'cat "$CODEX_HOME_OTHER/skills/testing/SKILL.md"',
  'cat "$CODEX_HOME/skills/$name/SKILL.md"',
  'cat "$CODEX_HOME/skills/../skills/testing/SKILL.md"',
  'false && cat "$CODEX_HOME/skills/testing/SKILL.md"',
])('it ignores an uncertain Codex read in %s', (command) => {
  expect(collectCommandReads(command, '/repo', null, '/cloud')).toStrictEqual([]);
});

test('it ignores an unquoted Codex home that splits into words', () => {
  expect(
    collectCommandReads('cat $CODEX_HOME/skills/testing/SKILL.md', '/repo', null, '/cloud home'),
  ).toStrictEqual([]);
});

test('it keeps a nonbreaking space in an unquoted Codex home', () => {
  expect(
    collectCommandReads(
      'cat $CODEX_HOME/skills/testing/SKILL.md',
      '/repo',
      null,
      '/cloud\u00A0home',
    ),
  ).toStrictEqual(['/cloud\u00A0home/skills/testing/SKILL.md']);
});

test('it keeps spaces in a quoted Codex path', () => {
  expect(
    collectCommandReads('cat "$CODEX_HOME/skills/my skill/SKILL.md"', '/repo', null, '/cloud home'),
  ).toStrictEqual(['/cloud home/skills/my skill/SKILL.md']);
});
