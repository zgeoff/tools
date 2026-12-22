import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { runGit } from '@zgeoff/testing/git';
import { $ } from 'bun';

async function setupTest() {
  const outsideDirectory = await mkdtemp(
    join(tmpdir(), readRunFolderPrefix('check-prose-outside-')),
  );

  onTestFinished(() => rm(outsideDirectory, { recursive: true, force: true }));

  const directory = await mkdtemp(join(tmpdir(), readRunFolderPrefix('check-prose-')));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  // A pre-push hook in a linked worktree exports GIT_DIR, which would point git init and the
  // script's git calls at the real repository.
  const env = {
    PATH: process.env['PATH'],
    HOME: directory,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Test Author',
    GIT_AUTHOR_EMAIL: 'author@example.com',
    GIT_COMMITTER_NAME: 'Test Author',
    GIT_COMMITTER_EMAIL: 'author@example.com',
  };

  await runGit(directory, env, ['init', '-q']);

  const scriptPath = fileURLToPath(new URL('check-prose.sh', import.meta.url));

  const writeText = async (path: string, text: string) => {
    await mkdir(dirname(join(directory, path)), { recursive: true });
    await writeFile(join(directory, path), text);
  };

  const runCommit = async (message: string) => {
    await runGit(directory, env, ['add', '-A']);
    await runGit(directory, env, ['commit', '-q', '-m', message]);
  };

  const run = (...args: readonly string[]) =>
    $`bash ${scriptPath} ${args}`.cwd(directory).env(env).nothrow().quiet();

  const runInUtf8Locale = (...args: readonly string[]) =>
    $`bash ${scriptPath} ${args}`
      .cwd(directory)
      .env({ ...env, LC_ALL: 'C.UTF-8' })
      .nothrow()
      .quiet();

  const runWithStub = async (name: string, script: string, ...args: readonly string[]) => {
    const stubDirectory = await mkdtemp(join(tmpdir(), readRunFolderPrefix('check-prose-stub-')));

    onTestFinished(() => rm(stubDirectory, { recursive: true, force: true }));

    await writeFile(join(stubDirectory, name), `#!/bin/sh\n${script}\n`, { mode: 0o755 });

    return $`bash ${scriptPath} ${args}`
      .cwd(directory)
      .env({
        ...env,
        PATH: `${stubDirectory}:${process.env['PATH']}`,
        REAL_PATH: process.env['PATH'],
      })
      .nothrow()
      .quiet();
  };

  // Runs the script with a git that exits 128, printing nothing, for each call that matches the
  // shell pattern and whose number among those calls passes the test, such as -gt 1.
  const runWithFailingGit = async (
    pattern: string,
    callTest: string,
    args: readonly string[],
    options: { cwd?: string; baseRef?: string } = {},
  ) => {
    const stubDirectory = await mkdtemp(join(tmpdir(), readRunFolderPrefix('check-prose-stub-')));

    onTestFinished(() => rm(stubDirectory, { recursive: true, force: true }));

    await writeFile(
      join(stubDirectory, 'git'),
      `#!/bin/sh
case "$*" in
  ${pattern}) echo >>"$0.calls"; [ "$(wc -l <"$0.calls")" ${callTest} ] && exit 128 ;;
esac
PATH="$REAL_PATH" exec git "$@"
`,
      { mode: 0o755 },
    );

    return $`bash ${scriptPath} ${args}`
      .cwd(options.cwd ?? directory)
      .env({
        ...env,
        PATH: `${stubDirectory}:${process.env['PATH']}`,
        REAL_PATH: process.env['PATH'],
        GITHUB_BASE_REF: options.baseRef ?? '',
      })
      .nothrow()
      .quiet();
  };

  const runInPullRequest = (cwd: string, baseRef: string, args: readonly string[]) =>
    $`bash ${scriptPath} ${args}`
      .cwd(cwd)
      .env({ ...env, GITHUB_BASE_REF: baseRef })
      .nothrow()
      .quiet();

  const createOrigin = async () => {
    const originDir = await mkdtemp(join(tmpdir(), readRunFolderPrefix('check-prose-origin-')));

    onTestFinished(() => rm(originDir, { recursive: true, force: true }));

    await $`git init -q --bare`.cwd(originDir).env(env).quiet();

    await runGit(directory, env, ['remote', 'add', 'origin', originDir]);

    return originDir;
  };

  // actions/checkout clones one branch with no history for a pull request.
  const createShallowClone = async (originDir: string, branch: string) => {
    const cloneDir = await mkdtemp(join(tmpdir(), readRunFolderPrefix('check-prose-clone-')));

    onTestFinished(() => rm(cloneDir, { recursive: true, force: true }));

    await $`git clone -q --depth 1 --branch ${branch} ${`file://${originDir}`} ${cloneDir}`
      .env(env)
      .quiet();

    return cloneDir;
  };

  return {
    outsideDirectory,
    directory,
    env,
    writeText,
    runCommit,
    run,
    runInUtf8Locale,
    runWithStub,
    runWithFailingGit,
    runInPullRequest,
    createOrigin,
    createShallowClone,
  };
}

test('it fails on a 251-word paragraph', async () => {
  const ctx = await setupTest();

  await ctx.writeText(
    'guide.md',
    `# Guide\n\n${'word word word word word word word word word word\n'.repeat(25)}word\n`,
  );

  const result = await ctx.run('guide.md');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      'Paragraphs over 250 words in a changed file (split each one; lists, tables and code blocks are exempt):\n' +
      'guide.md:3:251 words\n' +
      '\n',
    stderr: '',
  });
});

test('it warns and passes on a 151-word paragraph', async () => {
  const ctx = await setupTest();

  await ctx.writeText('guide.md', `# Guide\n\n${'word '.repeat(151)}\n`);

  const result = await ctx.run('guide.md');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout:
      'Paragraphs over 150 words in a changed file (warning; reread each one and split it where it defends a decision):\n' +
      'guide.md:3:151 words\n' +
      '\n' +
      'check-prose: clean (candidates above, if any, need judgment only)\n',
    stderr: '',
  });
});

test('it passes a 300-word fenced code block', async () => {
  const ctx = await setupTest();

  await ctx.writeText(
    'guide.md',
    `# Guide\n\n\`\`\`text\n${'word word word word word word word word word word\n'.repeat(30)}\`\`\`\n`,
  );

  const result = await ctx.run('guide.md');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'check-prose: clean (candidates above, if any, need judgment only)\n',
    stderr: '',
  });
});

test('it passes a long list, its wrapped lines and its later paragraphs', async () => {
  const ctx = await setupTest();

  const item = `- The first item.\n${'  word word word word word word word word word word\n'.repeat(30)}`;
  const step = `1. The first step.\n\n${'   word word word word word word word word word word\n'.repeat(30)}`;

  await ctx.writeText('guide.md', `# Guide\n\n${item}${item}\n${step}`);

  const result = await ctx.run('guide.md');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'check-prose: clean (candidates above, if any, need judgment only)\n',
    stderr: '',
  });
});

test.each<[string, string, number, string[]]>([
  ['a 250-word paragraph', `${'word '.repeat(250)}\n`, 0, ['guide.md:1:250 words']],
  ['a 150-word paragraph', `${'word '.repeat(150)}\n`, 0, []],
  [
    'a long table, block quote and frontmatter',
    `---\ndescription: ${'word '.repeat(300)}\n---\n\n| Name |\n| ---- |\n| ${'word '.repeat(300)}|\n\n${'> word word word word word word word word word word\n'.repeat(30)}`,
    0,
    [],
  ],
  ['a block quote with a lazy line', `> A quote.\n${'word '.repeat(300)}\n`, 0, []],
  [
    'prose up to a list that interrupts it',
    `${'word '.repeat(200)}\n- ${'word '.repeat(200)}\n`,
    0,
    ['guide.md:1:200 words'],
  ],
  [
    'a table without outer pipes',
    `Name | Description\n--- | ---\n${'word '.repeat(150)}| ${'word '.repeat(150)}\n`,
    0,
    [],
  ],
  [
    'prose above a table header',
    `${'word '.repeat(200)}\nName | Description\n--- | ---\n${'word '.repeat(150)}| ${'word '.repeat(150)}\n`,
    0,
    ['guide.md:1:200 words'],
  ],
  [
    'an HTML comment and an upper-case pre block across blank lines',
    `<!--\n\n${'word '.repeat(300)}\n\n-->\n\n<PRE>\n\n${'word '.repeat(300)}\n\n</PRE>\n\n${'word '.repeat(200)}\n`,
    0,
    ['guide.md:13:200 words'],
  ],
  [
    'an HTML comment right after a list item',
    `- An item.\n<!--\n\n${'word '.repeat(300)}\n\n-->\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:7:251 words'],
  ],
  [
    'an HTML comment right after indented code',
    `Intro.\n\n    const answer = 42;\n<!--\n\n${'word '.repeat(300)}\n\n-->\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:9:251 words'],
  ],
  [
    'an HTML comment marker in indented code',
    `    <!--\n\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:3:251 words'],
  ],
  [
    'paragraphs right after an HTML comment closes',
    `<!--\nA note for editors.\n-->\n${'word '.repeat(251)}\n\n<!-- A one-line note. -->\n${'word '.repeat(252)}\n`,
    1,
    ['guide.md:4:251 words', 'guide.md:7:252 words'],
  ],
  ['an empty HTML comment', `<!-->\n${'word '.repeat(251)}\n`, 1, ['guide.md:2:251 words']],
  [
    'a processing instruction',
    `<?php\n\n${'word '.repeat(300)}\n\n?>\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:6:251 words'],
  ],
  [
    'a declaration',
    `<!DOCTYPE\n\n${'word '.repeat(300)}\n\n>\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:6:251 words'],
  ],
  [
    'a CDATA section',
    `<![CDATA[\n\n${'word '.repeat(300)}\n\n]]>\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:6:251 words'],
  ],
  [
    'a script block with attributes',
    `<script type="text/x">\n\n${'word '.repeat(300)}\n\n</script>\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:6:251 words'],
  ],
  [
    'a tag whose name only starts with pre',
    `<preview>Text</preview>\n\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:3:251 words'],
  ],
  [
    'a block tag that a blank line ends',
    `<div>\n${'word '.repeat(300)}\n\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:4:251 words'],
  ],
  [
    'a lone tag that a blank line ends',
    `<span>\n${'word '.repeat(300)}\n\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:4:251 words'],
  ],
  [
    'a lone tag inside a paragraph',
    `${'word '.repeat(200)}\n<span>\n${'word '.repeat(100)}\n`,
    1,
    ['guide.md:1:301 words'],
  ],
  [
    'paragraphs that start with an inline tag or an autolink',
    `<https://example.com> ${'word '.repeat(250)}\n\n<em>Read this</em> ${'word '.repeat(249)}\n`,
    1,
    ['guide.md:1:251 words', 'guide.md:3:251 words'],
  ],
  [
    'a paragraph right after a link definition',
    `[ref]: https://example.com\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:2:251 words'],
  ],
  [
    'a link definition with its title on the next line',
    `[ref]: https://example.com\n"The title"\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:3:251 words'],
  ],
  [
    'a bracketed label that is not a link definition',
    `[Note]: ${'word '.repeat(250)}\n`,
    1,
    ['guide.md:1:251 words'],
  ],
  [
    'a paragraph right after a heading',
    `# Guide\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:2:251 words'],
  ],
  ['a line of seven hashes', `####### ${'word '.repeat(250)}\n`, 1, ['guide.md:1:251 words']],
  [
    'a long Setext heading',
    `${'word word word word word word word word word word\n'.repeat(26)}===\n\n${'word word word word word word word word word word\n'.repeat(26)}------\n`,
    0,
    [],
  ],
  [
    'a thematic break between paragraphs',
    `${'word '.repeat(200)}\n***\n${'word '.repeat(200)}\n`,
    0,
    ['guide.md:1:200 words', 'guide.md:3:200 words'],
  ],
  [
    'a wrapped line that starts with a number other than 1',
    `${'word '.repeat(200)}\n2024. ${'word '.repeat(100)}\n`,
    1,
    ['guide.md:1:301 words'],
  ],
  [
    'an indented line inside a paragraph',
    `${'word '.repeat(200)}\n    ${'word '.repeat(100)}\n`,
    1,
    ['guide.md:1:300 words'],
  ],
  [
    'a paragraph indented by three spaces',
    `   ${'word '.repeat(251)}\n`,
    1,
    ['guide.md:1:251 words'],
  ],
  ['a lazy line of a list item', `- ${'word '.repeat(100)}\n${'word '.repeat(200)}\n`, 0, []],
  [
    'a paragraph after a list and a blank line',
    `- An item.\n\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:3:251 words'],
  ],
  [
    'a nested list with a deeper paragraph',
    `- One.\n  - Two.\n\n    ${'word '.repeat(300)}\n`,
    0,
    [],
  ],
  [
    'a paragraph after a fence left open in a list item',
    `- An item.\n  \`\`\`text\n  code\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:4:251 words'],
  ],

  // CommonMark 4.1, thematic breaks.
  [
    'a thematic break of spaced hyphens between paragraphs',
    `${'word '.repeat(200)}\n- - -\n${'word '.repeat(200)}\n`,
    0,
    ['guide.md:1:200 words', 'guide.md:3:200 words'],
  ],
  [
    'a thematic break of underscores between paragraphs',
    `${'word '.repeat(200)}\n___\n${'word '.repeat(200)}\n`,
    0,
    ['guide.md:1:200 words', 'guide.md:3:200 words'],
  ],

  // CommonMark 4.2, ATX headings.
  [
    'an ATX heading that interrupts a paragraph',
    `${'word '.repeat(200)}\n## Heading\n${'word '.repeat(200)}\n`,
    0,
    ['guide.md:1:200 words', 'guide.md:3:200 words'],
  ],
  [
    'a hash with no space after it',
    `#hashtag ${'word '.repeat(250)}\n`,
    1,
    ['guide.md:1:251 words'],
  ],
  [
    'an ATX heading indented four columns inside a paragraph',
    `${'word '.repeat(200)}\n    # Not a heading\n`,
    0,
    ['guide.md:1:204 words'],
  ],

  // CommonMark 4.3, Setext headings.
  [
    'a Setext underline with inner spaces',
    `${'word '.repeat(200)}\n= =\n${'word '.repeat(100)}\n`,
    1,
    ['guide.md:1:302 words'],
  ],
  [
    'a Setext underline indented four columns',
    `${'word '.repeat(250)}\n    ===\n`,
    1,
    ['guide.md:1:251 words'],
  ],
  [
    'an underline under a paragraph of link definitions alone',
    `[ref]: /guide\n===\n${'word '.repeat(250)}\n`,
    1,
    ['guide.md:2:251 words'],
  ],
  [
    'a paragraph right after a Setext heading',
    `Heading\n===\n${'word '.repeat(250)}\n`,
    0,
    ['guide.md:3:250 words'],
  ],

  // CommonMark 4.4, indented code blocks.
  [
    'an HTML comment marker in tab-indented code',
    `\t<!--\n\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:3:251 words'],
  ],
  [
    'indented code after a paragraph and a blank line',
    `Intro.\n\n    ${'word '.repeat(300)}\n`,
    0,
    [],
  ],
  [
    'a fence marker in indented code',
    `Intro.\n\n    \`\`\`\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:4:251 words'],
  ],

  // CommonMark 4.5, fenced code blocks.
  [
    'a tilde fence',
    `~~~\n${'word '.repeat(300)}\n~~~\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:4:251 words'],
  ],
  [
    'a fence that a shorter marker leaves open',
    `\`\`\`\`\n${'word '.repeat(300)}\n\`\`\`\n${'word '.repeat(300)}\n\`\`\`\`\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:6:251 words'],
  ],
  [
    'a fence that a closer indented four columns leaves open',
    `\`\`\`\n${'word '.repeat(300)}\n    \`\`\`\n${'word '.repeat(300)}\n\`\`\`\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:6:251 words'],
  ],
  [
    'a tilde fence that backticks leave open',
    `~~~\n${'word '.repeat(300)}\n\`\`\`\n${'word '.repeat(300)}\n~~~\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:6:251 words'],
  ],
  [
    'a backtick fence whose info string holds a backtick',
    `\`\`\` a\`b ${'word '.repeat(250)}\n`,
    1,
    ['guide.md:1:252 words'],
  ],
  ['a fence left open to the end of the file', `\`\`\`text\n${'word '.repeat(300)}\n`, 0, []],
  [
    'a fence that interrupts a paragraph',
    `${'word '.repeat(200)}\n\`\`\`text\n${'word '.repeat(300)}\n\`\`\`\n`,
    0,
    ['guide.md:1:200 words'],
  ],

  // CommonMark 4.6, HTML blocks.
  [
    'lower-case cdata, which starts no HTML block',
    `<![cdata[\n\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:3:251 words'],
  ],
  [
    'a lone open tag with valid attributes',
    `<a href="/guide" title='Guide' hidden>\n${'word '.repeat(300)}\n\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:4:251 words'],
  ],
  [
    'a lone tag with an invalid attribute',
    `<span invalid=>\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:1:253 words'],
  ],
  [
    'a lone closing tag',
    `</span>\n${'word '.repeat(300)}\n\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:4:251 words'],
  ],
  [
    'a lone closing pre tag, which starts no HTML block',
    `</pre>\n${'word '.repeat(250)}\n`,
    1,
    ['guide.md:1:251 words'],
  ],
  [
    'a block tag that interrupts a paragraph',
    `${'word '.repeat(200)}\n<div>\n${'word '.repeat(300)}\n\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:5:251 words', 'guide.md:1:200 words'],
  ],
  [
    'a pre block that another raw-text closing tag ends',
    `<pre>\n\n${'word '.repeat(300)}\n</style>\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:5:251 words'],
  ],
  [
    'a declaration closed on its own line',
    `<!doctype html>\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:2:251 words'],
  ],
  [
    'a processing instruction that closes inside its own opener',
    `<?>\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:2:251 words'],
  ],
  [
    'a block tag in a file with CRLF line endings',
    `<div>\r\n\r\n${'word '.repeat(251)}\r\n`,
    1,
    ['guide.md:3:251 words'],
  ],

  // CommonMark 4.7, link reference definitions.
  [
    'a link definition with a single-quoted title',
    `[ref]: /guide '${'word '.repeat(251)}'\n`,
    0,
    [],
  ],
  [
    'a bare destination with an unclosed parenthesis',
    `[ref]: /guide( '${'word '.repeat(251)}'\n`,
    1,
    ['guide.md:1:254 words'],
  ],
  [
    'a bare destination with balanced parentheses',
    `[ref]: /guide(a) '${'word '.repeat(251)}'\n`,
    0,
    [],
  ],
  [
    'a bare destination with an escaped parenthesis',
    `[ref]: /guide\\( '${'word '.repeat(251)}'\n`,
    0,
    [],
  ],
  [
    'a single-quoted title on the next line',
    `[ref]: /guide\n'The title'\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:3:251 words'],
  ],
  [
    'a parenthesized title',
    `[ref]: /guide (The title)\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:2:251 words'],
  ],
  [
    'a title that spans lines',
    `[ref]: /guide '\nThe title\nruns on\n'\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:5:251 words'],
  ],
  [
    'a title that a blank line breaks',
    `[ref]: /guide 'The title ${'word '.repeat(250)}\n\nends here.'\n`,
    1,
    ['guide.md:1:254 words'],
  ],
  [
    'a destination on the next line',
    `[ref]:\n/guide\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:3:251 words'],
  ],
  [
    'an angle-bracket destination with a space',
    `[ref]: <my guide.md> "Title"\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:2:251 words'],
  ],
  [
    'an empty label, which makes no link definition',
    `[]: /guide\n${'word '.repeat(250)}\n`,
    1,
    ['guide.md:1:252 words'],
  ],
  [
    'a link definition inside a paragraph',
    `${'word '.repeat(200)}\n[ref]: /guide\n${'word '.repeat(100)}\n`,
    1,
    ['guide.md:1:302 words'],
  ],
  [
    'an invalid title on the line after a definition',
    `[ref]: /guide\n"The title" ${'word '.repeat(250)}\n`,
    1,
    ['guide.md:2:252 words'],
  ],
  [
    'link definitions in a row',
    `[a]: /a\n[b]: /b 'B'\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:3:251 words'],
  ],
  [
    'a label that spans lines',
    `[my\nref]: /guide\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:3:251 words'],
  ],
  [
    'a label of 999 characters',
    `[${'a'.repeat(999)}]: /guide\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:2:251 words'],
  ],
  [
    'a label of 1000 characters, which makes no link definition',
    `[${'a'.repeat(1000)}]: /guide\n${'word '.repeat(250)}\n`,
    1,
    ['guide.md:1:252 words'],
  ],

  // GFM 4.10, tables.
  [
    'a delimiter row with a different cell count',
    `a | b\n--- | --- | ---\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:1:259 words'],
  ],
  [
    'a table that a heading ends',
    `a | b\n--- | ---\nrow | row\n# Heading\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:5:251 words'],
  ],
  [
    'a table that a blank line ends',
    `a | b\n--- | ---\nrow | row\n\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:5:251 words'],
  ],
  ['a table row with no pipes', `a | b\n--- | ---\n${'word '.repeat(300)}\n`, 0, []],
  ['an escaped pipe in a table header', `a \\| b | c\n--- | ---\n${'word '.repeat(300)}\n`, 0, []],

  // CommonMark 5.1, block quotes.
  [
    'an unmarked line after a quoted heading',
    `> # Heading\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:2:251 words'],
  ],
  [
    'an unmarked line after quoted fenced code',
    `> \`\`\`\n> code\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:3:251 words'],
  ],
  [
    'an unmarked line after quoted indented code',
    `>     code\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:2:251 words'],
  ],
  [
    'an unmarked line after code that a tab after the quote marker indents',
    `>\t\tcode\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:2:251 words'],
  ],
  [
    'a thematic break right after a quote',
    `> A quote.\n***\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:3:251 words'],
  ],
  [
    'a line of hyphens after a quote, which is a thematic break and no underline',
    `> A quote.\n---\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:3:251 words'],
  ],
  [
    'an unmarked line after a heading in a quoted list item',
    `> - # Heading\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:2:251 words'],
  ],
  [
    'an unmarked line after a quoted list and a blank quoted line',
    `> - One.\n>\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:3:251 words'],
  ],
  [
    'a deeper paragraph of a list inside a quote',
    `> - One.\n>\n>   ${'word '.repeat(300)}\n`,
    0,
    [],
  ],
  ['a lazy line after a quote inside a list item', `- > A quote.\n${'word '.repeat(300)}\n`, 0, []],
  [
    'a paragraph after a quote inside a list item and a blank line',
    `- > A quote.\n\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:3:251 words'],
  ],
  [
    'a column-0 paragraph after a quote, a blank line and a quoted line',
    `> A quote.\n\n> More.\n\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:5:251 words'],
  ],
  [
    'a blank line after a quote',
    `> A quote.\n\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:3:251 words'],
  ],
  ['a lazy line after a nested quote', `> > A quote.\n${'word '.repeat(300)}\n`, 0, []],
  ['a lazy line after a quoted list item', `> - An item.\n${'word '.repeat(300)}\n`, 0, []],
  [
    'a quote that interrupts a paragraph',
    `${'word '.repeat(200)}\n> A quote.\n`,
    0,
    ['guide.md:1:200 words'],
  ],

  // CommonMark 5.2 and 5.3, list items and lists.
  [
    'an empty item, which cannot interrupt a paragraph',
    `${'word '.repeat(200)}\n*\n${'word '.repeat(100)}\n`,
    1,
    ['guide.md:1:301 words'],
  ],
  [
    'an ordered item numbered 1 that interrupts a paragraph',
    `${'word '.repeat(200)}\n1. ${'word '.repeat(200)}\n`,
    0,
    ['guide.md:1:200 words'],
  ],
  [
    'a ten-digit ordered marker',
    `1234567890. ${'word '.repeat(250)}\n`,
    1,
    ['guide.md:1:251 words'],
  ],
  [
    'an item whose content starts as indented code',
    `-     <!--\n\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:3:251 words'],
  ],
  [
    'an empty item followed by a blank line',
    `-\n\n  ${'word '.repeat(251)}\n`,
    1,
    ['guide.md:3:251 words'],
  ],
  [
    'a paragraph indented less than a tab-padded item',
    `-\tAn item.\n\n  ${'word '.repeat(251)}\n`,
    1,
    ['guide.md:3:251 words'],
  ],
  ['a tab-indented paragraph of a list item', `- An item.\n\n\t${'word '.repeat(300)}\n`, 0, []],
  [
    'a paragraph indented less than an ordered item',
    `1. An item.\n\n  ${'word '.repeat(251)}\n`,
    1,
    ['guide.md:3:251 words'],
  ],
  [
    'a paragraph indented less than a wide ordered item',
    `10.  An item.\n\n   ${'word '.repeat(251)}\n`,
    1,
    ['guide.md:3:251 words'],
  ],
  ['a paragraph of a wide ordered item', `10.  An item.\n\n     ${'word '.repeat(300)}\n`, 0, []],
  [
    'a paragraph back at the outer item of a nested list',
    `- One.\n  - Two.\n\n  ${'word '.repeat(300)}\n`,
    0,
    [],
  ],
  [
    'a paragraph after a sibling item that ends a nested list',
    `- One.\n  - Two.\n- Three.\n\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:5:251 words'],
  ],
  [
    'a paragraph after an item that interrupts a paragraph and holds an empty item',
    `${'word '.repeat(200)}\n- -\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:3:251 words', 'guide.md:1:200 words'],
  ],
  [
    'a column-0 paragraph after a list, a blank line and an indented line',
    `- An item.\n\n  More.\n\n${'word '.repeat(251)}\n`,
    1,
    ['guide.md:5:251 words'],
  ],
  ['an item whose content starts on the next line', `-\n  ${'word '.repeat(300)}\n`, 0, []],
  ['an item marker indented four columns', `    - ${'word '.repeat(300)}\n`, 0, []],
])('it reports the long paragraphs in %s', async (_label, text, status, reported) => {
  const ctx = await setupTest();

  await ctx.writeText('guide.md', text);

  const result = await ctx.run('guide.md');

  expect({
    exitCode: result.exitCode,
    reported: result.stdout
      .toString()
      .split('\n')
      .filter((line) => line.endsWith(' words')),
    stderr: result.stderr.toString(),
  }).toStrictEqual({ exitCode: status, reported, stderr: '' });
});

test('it keeps a separate paragraph count for each changed file', async () => {
  const ctx = await setupTest();

  await ctx.writeText('first.md', `${'word '.repeat(150)}\n`);
  await ctx.writeText('second.md', `${'word '.repeat(150)}\n`);

  const result = await ctx.run('first.md', 'second.md');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'check-prose: clean (candidates above, if any, need judgment only)\n',
    stderr: '',
  });
});

test('it ends a list and an open HTML comment at the end of their file', async () => {
  const ctx = await setupTest();

  await ctx.writeText('first.md', '- An item.\n<!--\n');
  await ctx.writeText('second.md', `${'word '.repeat(251)}\n`);

  const result = await ctx.run('first.md', 'second.md');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      'Paragraphs over 250 words in a changed file (split each one; lists, tables and code blocks are exempt):\n' +
      'second.md:1:251 words\n' +
      '\n',
    stderr: '',
  });
});

test('it skips a file the branch leaves unchanged since its base on origin', async () => {
  const ctx = await setupTest();

  await ctx.writeText('old.md', `${'word '.repeat(300)}\n`);
  await ctx.runCommit('add the old doc');

  await runGit(ctx.directory, ctx.env, ['update-ref', 'refs/remotes/origin/main', 'HEAD']);

  await ctx.writeText('new.md', `${'word '.repeat(260)}\n`);
  await ctx.runCommit('add the new doc');

  const result = await ctx.run('old.md', 'new.md');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      'Paragraphs over 250 words in a changed file (split each one; lists, tables and code blocks are exempt):\n' +
      'new.md:1:260 words\n' +
      '\n',
    stderr: '',
  });
});

test('it checks uncommitted edits and says so when origin has no base', async () => {
  const ctx = await setupTest();

  await ctx.writeText('old.md', `${'word '.repeat(300)}\n`);
  await ctx.writeText('edited.md', 'A short doc.\n');
  await ctx.runCommit('add the docs');
  await ctx.writeText('edited.md', `${'word '.repeat(260)}\n`);

  const result = await ctx.run('old.md', 'edited.md');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      'Paragraphs over 250 words in a changed file (split each one; lists, tables and code blocks are exempt):\n' +
      'edited.md:1:260 words\n' +
      '\n',
    stderr:
      'check-prose: no merge base with origin/main, so the paragraph check reads only uncommitted files\n',
  });
});

test('it checks a staged file before the first commit', async () => {
  const ctx = await setupTest();

  await ctx.writeText('guide.md', `${'word '.repeat(251)}\n`);

  await runGit(ctx.directory, ctx.env, ['add', 'guide.md']);

  const result = await ctx.run('guide.md');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      'Paragraphs over 250 words in a changed file (split each one; lists, tables and code blocks are exempt):\n' +
      'guide.md:1:251 words\n' +
      '\n',
    stderr: '',
  });
});

test('it fetches the base branch in a pull-request run with no origin history', async () => {
  const ctx = await setupTest();

  await ctx.writeText('old.md', `${'word '.repeat(300)}\n`);
  await ctx.runCommit('add the old doc');
  await ctx.createOrigin();

  await runGit(ctx.directory, ctx.env, ['push', '-q', 'origin', 'HEAD:main']);
  await runGit(ctx.directory, ctx.env, ['update-ref', '-d', 'refs/remotes/origin/main']);

  await ctx.writeText('new.md', `${'word '.repeat(260)}\n`);
  await ctx.runCommit('add the new doc');

  const result = await ctx.runInPullRequest(ctx.directory, 'main', ['old.md', 'new.md']);

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      'Paragraphs over 250 words in a changed file (split each one; lists, tables and code blocks are exempt):\n' +
      'new.md:1:260 words\n' +
      '\n',
    stderr: '',
  });
});

test('it counts only the PR documents in a shallow pull-request merge checkout', async () => {
  const ctx = await setupTest();

  await ctx.writeText('readme.md', 'A short doc.\n');
  await ctx.runCommit('add the readme');

  await runGit(ctx.directory, ctx.env, ['branch', '-M', 'main']);
  await runGit(ctx.directory, ctx.env, ['branch', 'feature']);

  await ctx.writeText('base.md', `${'word '.repeat(260)}\n`);
  await ctx.runCommit('add a doc on the base');

  await runGit(ctx.directory, ctx.env, ['checkout', '-q', 'feature']);

  await ctx.writeText('pr.md', `${'word '.repeat(270)}\n`);
  await ctx.runCommit('add a doc on the PR');

  await runGit(ctx.directory, ctx.env, ['checkout', '-q', '-b', 'pull-merge', 'main']);
  await runGit(ctx.directory, ctx.env, ['merge', '-q', '--no-edit', 'feature']);

  const originDir = await ctx.createOrigin();

  await runGit(ctx.directory, ctx.env, ['push', '-q', 'origin', 'main', 'pull-merge']);

  const cloneDir = await ctx.createShallowClone(originDir, 'pull-merge');
  const result = await ctx.runInPullRequest(cloneDir, 'main', ['base.md', 'pr.md']);

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      'Paragraphs over 250 words in a changed file (split each one; lists, tables and code blocks are exempt):\n' +
      'pr.md:1:270 words\n' +
      '\n',
    stderr: '',
  });
});

test('it checks a changed file whose name holds a space', async () => {
  const ctx = await setupTest();

  await ctx.writeText('user guide.md', `${'word '.repeat(251)}\n`);

  const result = await ctx.run('user guide.md');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      'Paragraphs over 250 words in a changed file (split each one; lists, tables and code blocks are exempt):\n' +
      'user guide.md:1:251 words\n' +
      '\n',
    stderr: '',
  });
});

test('it checks a changed file whose name holds an equals sign', async () => {
  const ctx = await setupTest();

  await ctx.writeText('mode=fast.md', `${'word '.repeat(251)}\n`);

  const result = await ctx.run('mode=fast.md');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      'Paragraphs over 250 words in a changed file (split each one; lists, tables and code blocks are exempt):\n' +
      'mode=fast.md:1:251 words\n' +
      '\n',
    stderr: '',
  });
});

test('it checks a changed file whose name starts with a dash', async () => {
  const ctx = await setupTest();

  await ctx.writeText('-guide.md', `${'word '.repeat(251)}\n`);

  const result = await ctx.run('-guide.md');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      'Paragraphs over 250 words in a changed file (split each one; lists, tables and code blocks are exempt):\n' +
      '-guide.md:1:251 words\n' +
      '\n',
    stderr: '',
  });
});

test('it reports a unit joined to its number in files named with an equals sign, a dash or a space', async () => {
  const ctx = await setupTest();

  await ctx.writeText('mode=fast.md', 'The cache holds 64KB.\n');
  await ctx.writeText('-guide.md', 'The cache holds 64KB.\n');
  await ctx.writeText('user guide.md', 'The cache holds 64KB.\n');

  const result = await ctx.run('mode=fast.md', '-guide.md', 'user guide.md');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      'Number joined to its unit ("64KB"; write "64 KB"; code blocks are exempt):\n' +
      '-guide.md:1:The cache holds 64KB.\n' +
      'mode=fast.md:1:The cache holds 64KB.\n' +
      'user guide.md:1:The cache holds 64KB.\n' +
      '\n',
    stderr: '',
  });
});

test('it passes each term that rig defines in a skill', async () => {
  const ctx = await setupTest();

  await ctx.writeText(
    '.claude/skills/project-testing/SKILL.md',
    [
      '---',
      'name: project-testing',
      'description: Where each test of the demo service goes, by lane. Load it before a demo test.',
      '---',
      '',
      '- Put a test that needs the kiln in the `e2e` lane, and keep it out of the unit lane.',
      '- The unit run leaves every other lane out, so the lanes never share a kiln.',
      '',
    ].join('\n'),
  );

  const result = await ctx.run('.claude/skills/project-testing/SKILL.md');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'check-prose: clean (candidates above, if any, need judgment only)\n',
    stderr: '',
  });
});

test('it passes a banned word in a code span or a code block', async () => {
  const ctx = await setupTest();

  await ctx.writeText(
    'guide.md',
    '# Guide\n\nRun the `lint-seams` check.\n\n```text\nlint-seams --all\n```\n\n~~~text\nseams\n~~~\n',
  );

  const result = await ctx.run('guide.md');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'check-prose: clean (candidates above, if any, need judgment only)\n',
    stderr: '',
  });
});

test('it passes a banned word in a code span that opens with a run of backticks', async () => {
  const ctx = await setupTest();

  await ctx.writeText(
    'guide.md',
    '# Guide\n\nRun the ``lint-seams`` check, then ``echo `seams` `` and ```seams```.\n',
  );

  const result = await ctx.run('guide.md');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'check-prose: clean (candidates above, if any, need judgment only)\n',
    stderr: '',
  });
});

test('it reports a banned word after a backtick run that nothing closes', async () => {
  const ctx = await setupTest();

  await ctx.writeText('guide.md', '# Guide\n\nThe ``lint` check covers the seams.\n');

  const result = await ctx.run('guide.md');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout: 'Banned words:\nguide.md:3:The ``lint` check covers the seams.\n\n',
    stderr: '',
  });
});

test('it reports a banned word in prose beside a code span', async () => {
  const ctx = await setupTest();

  await ctx.writeText('guide.md', '# Guide\n\nThe `lint` check covers the seams.\n');

  const result = await ctx.run('guide.md');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout: 'Banned words:\nguide.md:3:The `lint` check covers the seams.\n\n',
    stderr: '',
  });
});

test('it reports a banned word in a code span outside Markdown', async () => {
  const ctx = await setupTest();

  await ctx.writeText('notes.txt', 'Run the `lint-seams` check.\n');

  const result = await ctx.run('notes.txt');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout: 'Banned words:\nnotes.txt:1:Run the `lint-seams` check.\n\n',
    stderr: '',
  });
});

test.each<[string, string, number, string]>([
  [
    'an uppercase CAS',
    'The store does a CAS on each write.\n',
    1,
    'Banned words:\nguide.md:1:The store does a CAS on each write.\n\n',
  ],
  [
    'a plural CAs',
    'The cluster trusts two CAs.\n',
    0,
    'check-prose: clean (candidates above, if any, need judgment only)\n',
  ],
  [
    'a code fence',
    'Close each code fence.\n',
    0,
    'check-prose: clean (candidates above, if any, need judgment only)\n',
  ],
  [
    'a Surface in any case',
    'The Surface grows.\n',
    1,
    'Banned words:\nguide.md:1:The Surface grows.\n\n',
  ],
])('it checks %s in Markdown prose', async (_name, text, status, stdout) => {
  const ctx = await setupTest();

  await ctx.writeText('guide.md', text);

  const result = await ctx.run('guide.md');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({ exitCode: status, stdout, stderr: '' });
});

test('it reads the default branch from origin/HEAD', async () => {
  const ctx = await setupTest();

  await ctx.writeText('old.md', `${'word '.repeat(300)}\n`);
  await ctx.runCommit('add the old doc');

  await runGit(ctx.directory, ctx.env, ['update-ref', 'refs/remotes/origin/trunk', 'HEAD']);

  await runGit(ctx.directory, ctx.env, [
    'symbolic-ref',
    'refs/remotes/origin/HEAD',
    'refs/remotes/origin/trunk',
  ]);

  await ctx.writeText('new.md', `${'word '.repeat(251)}\n`);
  await ctx.runCommit('add the new doc');

  const result = await ctx.run('old.md', 'new.md');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      'Paragraphs over 250 words in a changed file (split each one; lists, tables and code blocks are exempt):\n' +
      'new.md:1:251 words\n' +
      '\n',
    stderr: '',
  });
});

test('it prints an "A x is a" definition as a candidate and passes', async () => {
  const ctx = await setupTest();

  await ctx.writeText(
    'guide.md',
    'A ledger is a sequence of entries.\nThe ledger holds a row is a guess.\n',
  );

  const result = await ctx.run('guide.md');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout:
      'Candidates — sentence-initial "A x is a" definitions; keep one only where the reader needs the term defined:\n' +
      'guide.md:1:A ledger is a sequence of entries.\n' +
      '\n' +
      'check-prose: clean (candidates above, if any, need judgment only)\n',
    stderr: '',
  });
});

test('it prints contrast frames, counted lists and stock openers as candidates and passes', async () => {
  const ctx = await setupTest();

  await ctx.writeText(
    'guide.md',
    'Water at the root, not the leaves.\n' +
      'Prune in March rather than May.\n' +
      'A bed goes wrong in three ways.\n' +
      'This skill helps you plan a bed.\n' +
      'Water the bed, not later.\n',
  );

  const result = await ctx.run('guide.md');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout:
      'Candidates — contrast frames, counted lists and stock openers; state the move, name the items, open with the job:\n' +
      'guide.md:1:Water at the root, not the leaves.\n' +
      'guide.md:2:Prune in March rather than May.\n' +
      'guide.md:3:A bed goes wrong in three ways.\n' +
      'guide.md:4:This skill helps you plan a bed.\n' +
      '\n' +
      'check-prose: clean (candidates above, if any, need judgment only)\n',
    stderr: '',
  });
});

test('it prints a thing that says as a candidate and passes a pointer to a doc and a noun', async () => {
  const ctx = await setupTest();

  await ctx.writeText(
    'guide.md',
    'The config file says which port to use.\n\n' +
      'The ledger tells you the balance.\n\n' +
      'Run the tests as the guide says.\n\n' +
      'Tag the release as [the release notes](notes.md) say, then as the runbook says.\n\n' +
      'Sort the file names and the table names.\n\n' +
      'Mark the sample as spoiled.\n\n' +
      'The manifest says which bin to use.\n\n' +
      'Mark the jar as spoiled. The crate says which shelf to use.\n',
  );

  const result = await ctx.run('guide.md');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout:
      'Candidates — speech verbs on data artifacts; make the thing the reader wants the subject, as in "The config is in the file":\n' +
      'guide.md:1:The config file says which port to use.\n' +
      'guide.md:3:The ledger tells you the balance.\n' +
      'guide.md:13:The manifest says which bin to use.\n' +
      'guide.md:15:Mark the jar as spoiled. The crate says which shelf to use.\n' +
      '\n' +
      'check-prose: clean (candidates above, if any, need judgment only)\n',
    stderr: '',
  });
});

test('it passes "fenced code" as the Markdown sense of the word', async () => {
  const ctx = await setupTest();

  await ctx.writeText('guide.md', 'Skip fenced code blocks.\n');

  const result = await ctx.run('guide.md');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'check-prose: clean (candidates above, if any, need judgment only)\n',
    stderr: '',
  });
});

test('it skips the docs-writing, skill-writing and deslop skills under each skills folder', async () => {
  const ctx = await setupTest();

  const paths = [
    '.agents/skills/docs-writing/SKILL.md',
    '.claude/skills/skill-writing/SKILL.md',
    'skills/docs-writing/references/readmes.md',
    'skills/deslop/SKILL.md',
    'skills/demo/SKILL.md',
  ];

  for (const path of paths) {
    await mkdir(dirname(join(ctx.directory, path)), { recursive: true });

    await ctx.writeText(path, 'The cache is load-bearing.\n');
  }

  const result = await ctx.run('.agents', '.claude', 'skills');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout: 'Banned words:\nskills/demo/SKILL.md:1:The cache is load-bearing.\n\n',
    stderr: '',
  });
});

test('it reads the READMEs, the docs, the spike results and the skills when given no path', async () => {
  const ctx = await setupTest();

  await ctx.writeText('README.md', '# Kettle\n\nThe lid is load-bearing.\n');
  await ctx.writeText('docs/overview.md', 'The cache is load-bearing.\n');
  await ctx.writeText('research/cold-start/results.md', 'The pool is load-bearing.\n');
  await ctx.writeText('.agents/skills/demo/SKILL.md', 'The queue is load-bearing.\n');
  await ctx.writeText('.claude/skills/demo/README.md', 'The log is load-bearing.\n');
  await ctx.writeText('skills/other/SKILL.md', 'The lock is load-bearing.\n');
  await ctx.writeText('sync/skills/base/SKILL.md', 'The tap is load-bearing.\n');
  await ctx.writeText('CHANGELOG.md', 'The release is load-bearing.\n');

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      'Banned words:\n' +
      '.agents/skills/demo/SKILL.md:1:The queue is load-bearing.\n' +
      '.claude/skills/demo/README.md:1:The log is load-bearing.\n' +
      'README.md:3:The lid is load-bearing.\n' +
      'docs/overview.md:1:The cache is load-bearing.\n' +
      'research/cold-start/results.md:1:The pool is load-bearing.\n' +
      'skills/other/SKILL.md:1:The lock is load-bearing.\n' +
      'sync/skills/base/SKILL.md:1:The tap is load-bearing.\n' +
      '\n',
    stderr: '',
  });
});

test('it passes a repo with no doc when given no path', async () => {
  const ctx = await setupTest();

  await ctx.writeText('CHANGELOG.md', 'The release is load-bearing.\n');

  const result = await ctx.run();

  expect({ exitCode: result.exitCode, stderr: result.stderr.toString() }).toStrictEqual({
    exitCode: 0,
    stderr: '',
  });
});

test('it skips a skill that git marks linguist-vendored when given no path', async () => {
  const ctx = await setupTest();

  await ctx.writeText('.gitattributes', '.claude/skills/vendor-db/** linguist-vendored\n');
  await ctx.writeText('.claude/skills/vendor-db/SKILL.md', 'The cache is load-bearing.\n');

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'check-prose: clean (candidates above, if any, need judgment only)\n',
  });
});

test('it fails a value with a unit under docs/architecture but not one in code or a year', async () => {
  const ctx = await setupTest();

  await ctx.writeText(
    'docs/architecture/overview.md',
    [
      'The design dates from the 1990s.',
      'The grid is 2d.',
      'Run `sleep 5s` to wait.',
      'The reaper waits 30 s.',
      '',
    ].join('\n'),
  );

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      'Values with units under docs/architecture (the code owns its values; code blocks are exempt):\n' +
      'docs/architecture/overview.md:4:The reaper waits 30 s.\n' +
      '\n',
  });
});

test('it exits 2 and checks nothing when git cannot list the files', async () => {
  const ctx = await setupTest();

  await ctx.writeText('README.md', '# Kettle\n');
  await ctx.writeText('.git/index', 'not an index');

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr: expect.stringContaining('check-prose: git ls-files failed, so no doc was checked\n'),
  });
});

test('it exits 2 and asks for a git work tree or a path when run outside one with no path', async () => {
  const ctx = await setupTest();

  const scriptPath = fileURLToPath(new URL('check-prose.sh', import.meta.url));

  const result = await $`bash ${scriptPath}`
    .cwd(ctx.outsideDirectory)
    .env({ PATH: process.env['PATH'], HOME: ctx.outsideDirectory })
    .nothrow()
    .quiet();

  expect({ exitCode: result.exitCode, stderr: result.stderr.toString() }).toStrictEqual({
    exitCode: 2,
    stderr:
      'check-prose: run it inside a git work tree, or name the files to check, because with no path it lists the files with git\n',
  });
});

test('it checks the files it is given outside a git work tree', async () => {
  const ctx = await setupTest();

  const scriptPath = fileURLToPath(new URL('check-prose.sh', import.meta.url));

  await mkdir(join(ctx.outsideDirectory, 'notes'));
  await writeFile(join(ctx.outsideDirectory, 'notes', 'pr.md'), '# Change\n\nThe seams show.\n');

  await writeFile(
    join(ctx.outsideDirectory, 'notes', 'plan.md'),
    `# Plan\n\n${'word '.repeat(260)}\n`,
  );

  const result = await $`bash ${scriptPath} notes/pr.md notes/plan.md`
    .cwd(ctx.outsideDirectory)
    .env({ PATH: process.env['PATH'], HOME: ctx.outsideDirectory })
    .nothrow()
    .quiet();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      'Banned words:\n' +
      'notes/pr.md:3:The seams show.\n' +
      '\n' +
      'Paragraphs over 250 words in a changed file (split each one; lists, tables and code blocks are exempt):\n' +
      'notes/plan.md:3:260 words\n' +
      '\n',
    stderr: '',
  });
});

test('it exits 2 outside a git work tree when a path leaves the current directory', async () => {
  const ctx = await setupTest();

  const scriptPath = fileURLToPath(new URL('check-prose.sh', import.meta.url));

  await mkdir(join(ctx.outsideDirectory, 'here'));
  await writeFile(join(ctx.outsideDirectory, 'pr.md'), '# Change\n');

  const result = await $`bash ${scriptPath} ${join(ctx.outsideDirectory, 'pr.md')}`
    .cwd(join(ctx.outsideDirectory, 'here'))
    .env({ PATH: process.env['PATH'], HOME: ctx.outsideDirectory })
    .nothrow()
    .quiet();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr: expect.stringContaining(
      'check-prose: git grep could not read the paths; outside a git work tree, name files under the current directory, so no doc was checked\n',
    ),
  });
});

test('it fails without printing clean when perl is missing', async () => {
  const ctx = await setupTest();

  await ctx.writeText('guide.md', '# Guide\n\nThe seams show.\n');

  const result = await ctx.runWithStub('perl', 'exit 127', 'guide.md');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr: 'check-prose: perl is required and was not found on the PATH, so no doc was checked\n',
  });
});

test('it fails without printing clean when the Perl matcher breaks mid-run', async () => {
  const ctx = await setupTest();

  await ctx.writeText('guide.md', '# Guide\n\nThe seams show.\n');

  const result = await ctx.runWithStub(
    'perl',
    '[ "$1" = -e ] && exit 0; cat > /dev/null; exit 2',
    'guide.md',
  );

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString().includes('clean'),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 2,
    stdout: false,
    stderr: 'check-prose: a check failed to run, so the result above is incomplete\n',
  });
});

test('it fails without printing clean when git grep errors', async () => {
  const ctx = await setupTest();

  await ctx.writeText('guide.md', '# Guide\n\nThe seams show.\n');

  const result = await ctx.runWithStub(
    'git',
    `if [ "$1" = grep ] && [ "$2" = --untracked ]; then exit 128; fi; PATH='${process.env['PATH']}' exec git "$@"`,
    'guide.md',
  );

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString().includes('clean'),
  }).toStrictEqual({ exitCode: 2, stdout: false });
});

test('it reports a banned word that a letter folding to s starts, as grep does under UTF-8', async () => {
  const ctx = await setupTest();

  await ctx.writeText('guide.md', 'The ſeams are tight.\n');

  const result = await ctx.run('guide.md');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout: 'Banned words:\nguide.md:1:The ſeams are tight.\n\n',
    stderr: '',
  });
});

test('it passes a banned word that a non-ASCII letter follows', async () => {
  const ctx = await setupTest();

  await ctx.writeText('guide.md', 'The seamsé are tight.\n');

  const result = await ctx.run('guide.md');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'check-prose: clean (candidates above, if any, need judgment only)\n',
    stderr: '',
  });
});

test('it reports a banned word on a line that holds invalid UTF-8', async () => {
  const ctx = await setupTest();

  await writeFile(
    join(ctx.directory, 'guide.md'),
    Buffer.concat([Buffer.from('The seams '), Buffer.from([0xff]), Buffer.from(' are tight.\n')]),
  );

  const result = await ctx.run('guide.md');

  expect({ exitCode: result.exitCode, stderr: result.stderr.toString() }).toStrictEqual({
    exitCode: 1,
    stderr: '',
  });
});

test('it reports a non-ASCII banned word on a line that also holds invalid UTF-8', async () => {
  const ctx = await setupTest();

  await writeFile(
    join(ctx.directory, 'guide.md'),
    Buffer.concat([Buffer.from('The ſeams '), Buffer.from([0xff]), Buffer.from(' are tight.\n')]),
  );

  const result = await ctx.run('guide.md');

  expect({ exitCode: result.exitCode, stderr: result.stderr.toString() }).toStrictEqual({
    exitCode: 1,
    stderr: '',
  });
});

test('it reports a banned word beside a line with invalid UTF-8 under a UTF-8 locale', async () => {
  const ctx = await setupTest();

  await writeFile(
    join(ctx.directory, 'mixed.md'),
    Buffer.concat([
      Buffer.from('A plain line.\nThe ſeams '),
      Buffer.from([0xff]),
      Buffer.from(' are tight.\n'),
    ]),
  );

  await runGit(ctx.directory, ctx.env, ['add', '-A']);

  const result = await ctx.runInUtf8Locale('mixed.md');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout: 'Banned words:\nmixed.md:2:The ſeams \uFFFD are tight.\n\n',
    stderr: '',
  });
});

test('it fails without printing clean when awk fails', async () => {
  const ctx = await setupTest();

  await ctx.writeText('guide.md', '# Guide\n\nThe seams show.\n');

  const result = await ctx.runWithStub('awk', 'exit 2', 'guide.md');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString().includes('clean'),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 2,
    stdout: false,
    stderr: 'check-prose: a check failed to run, so the result above is incomplete\n',
  });
});

// The first matching call checks that the paths can be listed, and the second is for one check.
test('it fails when git cannot list the named files for a check', async () => {
  const ctx = await setupTest();

  await ctx.writeText('guide.md', 'The cache holds 64KB.\n');

  const result = await ctx.runWithFailingGit(
    "'ls-files -z --cached --others '*'linguist-vendored=true)'",
    '-eq 2',
    ['guide.md'],
  );

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr:
      'check-prose: git ls-files failed with status 128, so a check did not run\n' +
      'check-prose: a check failed to run, so the result above is incomplete\n',
  });
});

test('it fails when git cannot list the files for the banned words', async () => {
  const ctx = await setupTest();

  await ctx.writeText('guide.md', 'The seams show.\n');

  const result = await ctx.runWithFailingGit("'ls-files '*' :(exclude)agents'", '-gt 0', [
    'guide.md',
  ]);

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr:
      'check-prose: git ls-files failed with status 128, so a check did not run\n' +
      'check-prose: a check failed to run, so the result above is incomplete\n',
  });
});

test('it fails when git cannot list the named files outside a work tree', async () => {
  const ctx = await setupTest();

  await writeFile(join(ctx.outsideDirectory, 'guide.md'), 'The cache holds 64KB.\n');

  const result = await ctx.runWithFailingGit("'grep --no-index -z -l '*", '-eq 3', ['guide.md'], {
    cwd: ctx.outsideDirectory,
  });

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr:
      'check-prose: git grep failed with status 128, so a check did not run\n' +
      'check-prose: a check failed to run, so the result above is incomplete\n',
  });
});

// The seventh listing outside a work tree is the one that picks the files to count paragraphs in.
test('it fails when git cannot list the changed files outside a work tree', async () => {
  const ctx = await setupTest();

  await writeFile(join(ctx.outsideDirectory, 'guide.md'), `${'word '.repeat(260)}\n`);

  const result = await ctx.runWithFailingGit("'grep --no-index -z -l '*", '-eq 7', ['guide.md'], {
    cwd: ctx.outsideDirectory,
  });

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr:
      'check-prose: git grep failed with status 128, so a check did not run\n' +
      'check-prose: a check failed to run, so the result above is incomplete\n',
  });
});

test('it fails when git cannot list the staged files before the first commit', async () => {
  const ctx = await setupTest();

  await ctx.writeText('guide.md', `${'word '.repeat(260)}\n`);

  await runGit(ctx.directory, ctx.env, ['add', 'guide.md']);

  const result = await ctx.runWithFailingGit("'ls-files -z --cached'", '-gt 0', ['guide.md']);

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr:
      'check-prose: git ls-files failed with status 128, so a check did not run\n' +
      'check-prose: a check failed to run, so the result above is incomplete\n',
  });
});

test('it fails when git cannot list the files committed on the branch', async () => {
  const ctx = await setupTest();

  await ctx.writeText('old.md', 'A short doc.\n');
  await ctx.runCommit('add the old doc');

  await runGit(ctx.directory, ctx.env, ['update-ref', 'refs/remotes/origin/main', 'HEAD']);

  await ctx.writeText('guide.md', `${'word '.repeat(260)}\n`);
  await ctx.runCommit('add the guide');

  const result = await ctx.runWithFailingGit(
    "'diff -z --name-only --no-renames --diff-filter=d '?*' HEAD'",
    '-gt 0',
    ['guide.md'],
  );

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr:
      'check-prose: git diff failed with status 128, so a check did not run\n' +
      'check-prose: a check failed to run, so the result above is incomplete\n',
  });
});

test('it fails when git cannot list the files of a pull request with no origin history', async () => {
  const ctx = await setupTest();

  await ctx.writeText('old.md', 'A short doc.\n');
  await ctx.runCommit('add the old doc');
  await ctx.createOrigin();

  await runGit(ctx.directory, ctx.env, ['push', '-q', 'origin', 'HEAD:main']);
  await runGit(ctx.directory, ctx.env, ['update-ref', '-d', 'refs/remotes/origin/main']);

  await ctx.writeText('guide.md', `${'word '.repeat(260)}\n`);
  await ctx.runCommit('add the guide');

  const result = await ctx.runWithFailingGit("*' FETCH_HEAD HEAD'", '-gt 0', ['guide.md'], {
    baseRef: 'main',
  });

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr:
      'check-prose: git diff failed with status 128, so a check did not run\n' +
      'check-prose: a check failed to run, so the result above is incomplete\n',
  });
});

test('it fails when git cannot list the uncommitted files', async () => {
  const ctx = await setupTest();

  await ctx.writeText('guide.md', 'A short doc.\n');
  await ctx.runCommit('add the guide');

  await runGit(ctx.directory, ctx.env, ['update-ref', 'refs/remotes/origin/main', 'HEAD']);

  await ctx.writeText('guide.md', `${'word '.repeat(260)}\n`);

  const result = await ctx.runWithFailingGit(
    "'diff -z --name-only --no-renames --diff-filter=d HEAD'",
    '-gt 0',
    ['guide.md'],
  );

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr:
      'check-prose: git diff failed with status 128, so a check did not run\n' +
      'check-prose: a check failed to run, so the result above is incomplete\n',
  });
});

test('it fails when git cannot list the untracked files', async () => {
  const ctx = await setupTest();

  await ctx.writeText('old.md', 'A short doc.\n');
  await ctx.runCommit('add the old doc');

  await runGit(ctx.directory, ctx.env, ['update-ref', 'refs/remotes/origin/main', 'HEAD']);

  await ctx.writeText('guide.md', `${'word '.repeat(260)}\n`);

  const result = await ctx.runWithFailingGit("'ls-files -z --others '*", '-gt 0', ['guide.md']);

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr:
      'check-prose: git ls-files failed with status 128, so a check did not run\n' +
      'check-prose: a check failed to run, so the result above is incomplete\n',
  });
});

test('it fails when the listing of the named files stops partway', async () => {
  const ctx = await setupTest();

  await ctx.writeText('first.md', 'A short doc.\n');
  await ctx.writeText('second.md', 'The cache holds 64KB.\n');

  const result = await ctx.runWithStub(
    'git',
    `case "$*" in 'ls-files -z --cached --others '*'linguist-vendored=true)') echo >>"$0.ran"; if [ "$(wc -l <"$0.ran")" -eq 2 ]; then printf 'first.md\\0'; exit 128; fi ;; esac; PATH="$REAL_PATH" exec git "$@"`,
    'first.md',
    'second.md',
  );

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr:
      'check-prose: git ls-files failed with status 128, so a check did not run\n' +
      'check-prose: a check failed to run, so the result above is incomplete\n',
  });
});
