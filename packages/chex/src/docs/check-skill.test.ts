import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runBashScript } from '@zgeoff/testing/bin';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { $ } from 'bun';
import invariant from 'tiny-invariant';
import { buildSkillPageLines } from '../test-utils/build-skill-page-lines.ts';

// bash 3.2 is what macOS ships as /bin/bash. A host whose /bin/bash is newer cannot show a failure
// that only bash 3.2 has, so the test that needs it skips there.
const hasBash32 = Bun.spawnSync(['/bin/bash', '-c', 'echo "$BASH_VERSION"'])
  .stdout.toString()
  .startsWith('3.');

async function setupTest() {
  const outsideDirectory = await mkdtemp(
    join(tmpdir(), readRunFolderPrefix('check-skill-outside-')),
  );

  onTestFinished(() => rm(outsideDirectory, { recursive: true, force: true }));

  const directory = await mkdtemp(join(tmpdir(), readRunFolderPrefix('check-skill-')));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  // A pre-push hook in a linked worktree exports GIT_DIR, which would point git init and the
  // script's git calls at the real repository.
  const env = {
    PATH: process.env['PATH'],
    HOME: directory,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
  };

  await $`git init -q`.cwd(directory).env(env).quiet();

  const scriptPath = fileURLToPath(new URL('check-skill.sh', import.meta.url));

  const writePage = async (path: string, lines: readonly string[]) => {
    await mkdir(dirname(join(directory, path)), { recursive: true });
    await writeFile(join(directory, path), `${lines.join('\n')}\n`);
  };

  const run = (...args: readonly string[]) =>
    runBashScript({
      script: scriptPath,
      args,
      stubDirectory: join(outsideDirectory, 'stubs'),
      tempDirectory: outsideDirectory,
      commands: ['bash', 'bun', 'dirname', 'git', 'perl', 'sed', 'sort'],
      env: {
        GIT_CONFIG_GLOBAL: env.GIT_CONFIG_GLOBAL,
        GIT_CONFIG_NOSYSTEM: env.GIT_CONFIG_NOSYSTEM,
      },
      cwd: directory,
    });

  // A PATH that holds the commands the script calls, linked from this host's PATH, but no bun.
  const noBunPath = join(outsideDirectory, 'bin');

  await mkdir(noBunPath);

  for (const command of ['bash', 'git', 'perl', 'sed', 'sort', 'dirname']) {
    const commandPath = Bun.which(command);

    invariant(commandPath !== null, `${command} is not on the PATH`);

    await symlink(commandPath, join(noBunPath, command));
  }

  const runWithoutBun = () =>
    $`${join(noBunPath, 'bash')} ${scriptPath}`
      .cwd(directory)
      .env({ ...env, PATH: noBunPath })
      .nothrow()
      .quiet();

  return { outsideDirectory, directory, env, scriptPath, writePage, run, runWithoutBun };
}

test('it passes a skill with a name, a description, and short files', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description:',
    '  Commands and traps for the demo service. Load it before running or writing a demo test.',
    '---',
    '',
    '# Demo',
  ]);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'check-skill: 1 skills, 0 errors, 0 warnings\n',
    stderr: '',
  });
});

test('it fails a skill with no description', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/demo/SKILL.md', ['---', 'name: demo', '---']);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      '.claude/skills/demo/SKILL.md: has no description\n' +
      'check-skill: 1 skills, 1 errors, 0 warnings\n',
    stderr: '',
  });
});

test('it reads a name and description past quotes and trailing comments', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo # the command name',
    "description: 'Commands for the demo service. Load it before a demo test.' # one line",
    '---',
  ]);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'check-skill: 1 skills, 0 errors, 0 warnings\n',
    stderr: '',
  });
});

test.each([
  ['on the key line', ['description: How to run the demo service: start it, then seed it.']],
  [
    'inside a folded line',
    [
      'description:',
      '  How to run the demo service: start it, then seed it. Load it before a demo test.',
    ],
  ],
  [
    'at the end of a folded line',
    ['description:', '  Steps to run the demo service:', '  start it, then seed it.'],
  ],
  [
    'on a folded line after a plain first line',
    ['description: How to run the demo service.', '  Steps: start it, then seed it.'],
  ],
])('it fails a plain description with a colon %s', async (_, description) => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/demo/SKILL.md', ['---', 'name: demo', ...description, '---']);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      '.claude/skills/demo/SKILL.md: description holds a colon and a space, which YAML reads as a key in a plain scalar; reword it, or quote it or write it as a block scalar (>-)\n' +
      'check-skill: 1 skills, 1 errors, 0 warnings\n',
    stderr: '',
  });
});

test.each([
  [
    'a double quote inside a double-quoted description',
    [
      'description:',
      '  "Tidies release notes. It cuts filler ("very", "really") and keeps each',
      '  entry to one line. Load it before a release."',
    ],
    4,
  ],
  [
    'an apostrophe inside a one-line single-quoted description',
    ["description: 'Formats the reader's release notes. Load it before a release.'"],
    3,
  ],
  [
    'an apostrophe inside a single-quoted description, before another key',
    [
      'description:',
      "  'Runs the demo service. Load the repo's project skill beside it; where they",
      "  disagree, the project skill wins.'",
      'metadata:',
      '  kind: rule-set',
    ],
    4,
  ],
  [
    'an apostrophe on the last line of a single-quoted description',
    [
      'description:',
      "  'Seeds the demo database. Load it before you run the",
      "  service's first test.'",
    ],
    5,
  ],
  [
    'an apostrophe in a single-quoted value after a valid two-line description',
    [
      'description:',
      "  'Seeds the demo database. Load it before you run the service''s",
      "  first test.'",
      "compatibility: 'Needs the service's database.'",
    ],
    6,
  ],
])(
  'it fails frontmatter that is not valid YAML at the line it breaks on: %s',
  async (_, description, line) => {
    const ctx = await setupTest();

    await ctx.writePage('.claude/skills/demo/SKILL.md', [
      '---',
      'name: demo',
      ...description,
      '---',
    ]);

    const result = await ctx.run();

    expect({
      exitCode: result.exitCode,
      stdout: result.stdout,
      stderr: result.stderr,
    }).toStrictEqual({
      exitCode: 1,
      stdout:
        `.claude/skills/demo/SKILL.md:${line}: frontmatter is not valid YAML (YAML Parse error: Unexpected token), so a strict loader refuses the skill; escape each quote inside a quoted value, or write the value as a block scalar (>-)\n` +
        'check-skill: 1 skills, 1 errors, 0 warnings\n',
      stderr: '',
    });
  },
);

test.each([
  [
    'escaped double quotes inside a double-quoted description',
    [
      'description:',
      String.raw`  "Tidies release notes. It cuts filler (\"very\", \"really\") and keeps each`,
      '  entry to one line. Load it before a release."',
    ],
  ],
  [
    'a doubled apostrophe inside a single-quoted description, before another key',
    [
      'description:',
      "  'Runs the demo service. Load the repo''s project skill beside it; where they",
      "  disagree, the project skill wins.'",
      'metadata:',
      '  kind: rule-set',
    ],
  ],
  [
    'an apostrophe inside a double-quoted description',
    [
      'description:',
      '  "Seeds the demo database. Load it before you run the',
      '  service\'s first test."',
    ],
  ],
])('it passes frontmatter that is valid YAML: %s', async (_, description) => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/demo/SKILL.md', ['---', 'name: demo', ...description, '---']);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'check-skill: 1 skills, 0 errors, 0 warnings\n',
    stderr: '',
  });
});

test('it stops with exit 2 when bun is not on the PATH', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description: Commands for the demo service. Load it before a demo test.',
    '---',
  ]);

  const result = await ctx.runWithoutBun();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr: 'check-skill: cannot run bun to parse the frontmatter: No such file or directory\n',
  });
});

test('it passes a colon and a space inside a literal block description', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description: |',
    '  How to run the demo service: start it, then seed it.',
    '---',
  ]);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'check-skill: 1 skills, 0 errors, 0 warnings\n',
    stderr: '',
  });
});

test('it passes a colon and a space inside a quoted or block description, on either line', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/quoted/SKILL.md', [
    '---',
    'name: quoted',
    "description: 'How to run the demo service: start it, then seed it.'",
    '---',
  ]);

  await ctx.writePage('.claude/skills/next-line/SKILL.md', [
    '---',
    'name: next-line',
    'description:',
    '  "How to run the demo service: start it, then seed it."',
    '---',
  ]);

  await ctx.writePage('.claude/skills/block/SKILL.md', [
    '---',
    'name: block',
    'description: >-',
    '  How to run the demo service: start it, then seed it.',
    '---',
  ]);

  await ctx.writePage('.claude/skills/commented-block/SKILL.md', [
    '---',
    'name: commented-block',
    'description: >2- # one paragraph',
    '  How to run the demo service: start it, then seed it.',
    '---',
  ]);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'check-skill: 4 skills, 0 errors, 0 warnings\n',
    stderr: '',
  });
});

test('it passes a plain description whose colons have no space after them', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description: Run the demo service from https://example.com at 10:30 and seed it.',
    '---',
  ]);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'check-skill: 1 skills, 0 errors, 0 warnings\n',
    stderr: '',
  });
});

test('it checks a skill base under sync/skills/', async () => {
  const ctx = await setupTest();

  await ctx.writePage('sync/skills/demo/SKILL.md', ['---', 'name: demo', '---']);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      'sync/skills/demo/SKILL.md: has no description\n' +
      'check-skill: 1 skills, 1 errors, 0 warnings\n',
    stderr: '',
  });
});

test('it reads no colon in a comment after a plain description line', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description:',
    '  Commands for the demo service. # usage: local',
    '---',
  ]);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'check-skill: 1 skills, 0 errors, 0 warnings\n',
    stderr: '',
  });
});

test('it fails a description that holds only a comment', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description: # TODO',
    '---',
  ]);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      '.claude/skills/demo/SKILL.md: has no description\n' +
      'check-skill: 1 skills, 1 errors, 0 warnings\n',
    stderr: '',
  });
});

test('it fails a description that YAML reads as null', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description: null',
    '---',
  ]);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      '.claude/skills/demo/SKILL.md: has no description\n' +
      'check-skill: 1 skills, 1 errors, 0 warnings\n',
    stderr: '',
  });
});

test('it reads a null followed by a folded line as text', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description: null',
    '  checks for the demo service. Load it before a demo test.',
    '---',
  ]);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'check-skill: 1 skills, 0 errors, 0 warnings\n',
    stderr: '',
  });
});

test('it reads a null with a hash and no space before it as text', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description: null#marker',
    '---',
  ]);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'check-skill: 1 skills, 0 errors, 0 warnings\n',
    stderr: '',
  });
});

test('it fails a line anchor in a single-quoted HTML link', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description:',
    '  Commands and traps for the demo service. Load it before running or writing a demo test.',
    '---',
    '',
    "See <a href='guide.md#L42'>the guide</a>.",
  ]);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      '.claude/skills/demo/SKILL.md:7: link guide.md#L42 has a line anchor; name the target in the link text instead\n' +
      'check-skill: 1 skills, 1 errors, 0 warnings\n',
    stderr: '',
  });
});

test('it fails a name that differs from the folder', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/widgets/SKILL.md', [
    '---',
    'name: demo',
    'description:',
    '  Commands and traps for the demo service. Load it before running or writing a demo test.',
    '---',
  ]);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      '.claude/skills/widgets/SKILL.md: name demo does not match the folder widgets\n' +
      'check-skill: 1 skills, 1 errors, 0 warnings\n',
    stderr: '',
  });
});

test('it fails a folded description over 1,024 characters', async () => {
  const ctx = await setupTest();

  const line = `  ${'word '.repeat(19)}word`;

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description:',
    ...Array.from({ length: 11 }, () => line),
    '---',
  ]);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      '.claude/skills/demo/SKILL.md: description is 1099 characters, over the limit of 1024\n' +
      'check-skill: 1 skills, 1 errors, 0 warnings\n',
    stderr: '',
  });
});

test('it fails a link with a line anchor, but not one inside code', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description:',
    '  Commands and traps for the demo service. Load it before running or writing a demo test.',
    '---',
    '',
    'See [`loadTheme`](../../../src/load-theme.ts#L42).',
    'Never write `[x](y.ts#L1)`.',
    '',
    '```markdown',
    '[x](y.ts#L1)',
    '```',
    '',
    'Write the link as follows:',
    '',
    '    [x](y.ts#L1)',
    '',
    'Set `stack',
    '[x](y.ts#L1)` here.',
    '',
    'Type a ` then see [z](w.ts#L2).',
    'See [v](u.ts#L3).',
    '',
    '- Press ` to open [c](d.ts#L5).',
    '- Run [x](y.ts#L1) with `bun run test:e2e`.',
    '',
    'Type a ` here.',
    '```sh',
    'echo `date`',
    '```',
    'See [q](r.ts#L4).',
  ]);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      '.claude/skills/demo/SKILL.md:7: link ../../../src/load-theme.ts#L42 has a line anchor; name the target in the link text instead\n' +
      '.claude/skills/demo/SKILL.md:21: link w.ts#L2 has a line anchor; name the target in the link text instead\n' +
      '.claude/skills/demo/SKILL.md:22: link u.ts#L3 has a line anchor; name the target in the link text instead\n' +
      '.claude/skills/demo/SKILL.md:24: link d.ts#L5 has a line anchor; name the target in the link text instead\n' +
      '.claude/skills/demo/SKILL.md:25: link y.ts#L1 has a line anchor; name the target in the link text instead\n' +
      '.claude/skills/demo/SKILL.md:31: link r.ts#L4 has a line anchor; name the target in the link text instead\n' +
      'check-skill: 1 skills, 6 errors, 0 warnings\n',
    stderr: '',
  });
});

test('it fails a coined term in a skill and names its plain wording', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/project-testing/SKILL.md', [
    '---',
    'name: project-testing',
    'description: Where each test of the demo service goes, and the command that runs it.',
    '---',
    '',
    '- Put a test that needs the kiln or the glaze store in an `e2e/` folder. On a machine without',
    '  the kiln image, a pull of the image and a start of the kiln took 7.9 s, past the 5 s unit',
    '  limit. A test of the glaze store alone stays under the Unit Limit.',
  ]);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      '.claude/skills/project-testing/SKILL.md:8: "unit limit" is a coined term; write the timeout and the command it applies to, such as "the 5 s timeout of `bun run test`"\n' +
      'check-skill: 1 skills, 1 errors, 0 warnings\n',
    stderr: '',
  });
});

test('it passes each term that rig defines, in a skill and in a reference', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/project-testing/SKILL.md', [
    '---',
    'name: project-testing',
    'description: Where each test of the demo service goes, by lane. Load it before a demo test.',
    '---',
    '',
    '## Facts',
    '',
    '| Fact          | Value                                                |',
    '| ------------- | ---------------------------------------------------- |',
    '| Test commands | the unit lane `bun run test`, the e2e lane `rig e2e` |',
    '',
    '- Put a test that needs the kiln in the `e2e` lane, and keep it out of the unit lane.',
    '- The unit run leaves every other lane out, so a kiln test never slows the Unit-Run. Two unit',
    '  runs in a row share no state, and the lanes run one after another.',
    '- A systemd user unit runs the kiln daemon on the host.',
    '',
    '## References',
    '',
    '- [Slow tests](./references/slow.md): a test over the limit of its lane.',
  ]);

  await ctx.writePage('.claude/skills/project-testing/references/slow.md', [
    '# Slow tests',
    '',
    'Move a slow test out of the unit',
    'run and into the lane that starts the kiln.',
  ]);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'check-skill: 1 skills, 0 errors, 0 warnings\n',
    stderr: '',
  });
});

test('it fails a coined term in a reference, a footnote, the description, after a stray backtick, and across a line break', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description: Commands for the demo service, under the unit limit. Load it before a demo test.',
    '---',
    '',
    '## References',
    '',
    '- [Slow tests](./references/slow.md): a test over its timeout.',
  ]);

  await ctx.writePage('.claude/skills/demo/references/slow.md', [
    '# Slow tests',
    '',
    'Move a slow test that runs past the Unit Limit.',
    '',
    'Keep it under the unit',
    'limit.',
    '',
    '[^1]: The unit limit is 5 s here.',
    '',
    'Type a ` then read the unit limit.',
  ]);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      '.claude/skills/demo/SKILL.md:3: "unit limit" is a coined term; write the timeout and the command it applies to, such as "the 5 s timeout of `bun run test`"\n' +
      '.claude/skills/demo/references/slow.md:3: "unit limit" is a coined term; write the timeout and the command it applies to, such as "the 5 s timeout of `bun run test`"\n' +
      '.claude/skills/demo/references/slow.md:6: "unit limit" is a coined term; write the timeout and the command it applies to, such as "the 5 s timeout of `bun run test`"\n' +
      '.claude/skills/demo/references/slow.md:8: "unit limit" is a coined term; write the timeout and the command it applies to, such as "the 5 s timeout of `bun run test`"\n' +
      '.claude/skills/demo/references/slow.md:10: "unit limit" is a coined term; write the timeout and the command it applies to, such as "the 5 s timeout of `bun run test`"\n' +
      'check-skill: 1 skills, 5 errors, 0 warnings\n',
    stderr: '',
  });
});

test('it reads the indented text of a list item, and skips each line of an indented code block', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description: Commands for the demo service. Load it before a demo test.',
    '---',
    '',
    '- Put the test here.',
    '',
    '    It runs under the unit limit.',
    '',
    'Set the timeout in the config:',
    '',
    '    unit limit: 5s',
    '    [x](y.ts#L1)',
  ]);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      '.claude/skills/demo/SKILL.md:8: "unit limit" is a coined term; write the timeout and the command it applies to, such as "the 5 s timeout of `bun run test`"\n' +
      'check-skill: 1 skills, 1 errors, 0 warnings\n',
    stderr: '',
  });
});

test('it passes a coined term inside code, a link target or label, an HTML tag, a URL or a longer word', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description: Commands for the demo service. Load it before a demo test.',
    '---',
    '',
    '- Read the timeout from `unit limit` in the report of `rig unit`.',
    '- Read [the timeouts](<./guide.md#unit limit>), or <https://example.com/unit limit>.',
    '- Read https://example.com/unit%20limit/ for the flags.',
    '- Each subunit limit and each unit limiter has a test.',
    '<!-- the unit limit -->',
    '',
    'Read [the guide](<./a_(b)unit limit.md>), [the guide][unit limit] and <a href="./guide.md#unit limit">the guide</a>.',
    '',
    '[unit limit]: ./guide.md#timeouts',
    '',
    'Set the timeout in the config:',
    '',
    '    unit limit: 5s',
    '',
    'Set `the',
    'unit limit` in the config.',
    '',
    '```yaml',
    'unit limit: 5s',
    '```',
  ]);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'check-skill: 1 skills, 0 errors, 0 warnings\n',
    stderr: '',
  });
});

test('it warns and passes when SKILL.md is over 500 lines', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description:',
    '  Commands and traps for the demo service. Load it before running or writing a demo test.',
    '---',
    ...Array.from({ length: 500 }, () => 'Read.'),
  ]);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout:
      '.claude/skills/demo/SKILL.md: 505 lines, over 500; check that each section is one most tasks need (warning)\n' +
      'check-skill: 1 skills, 0 errors, 1 warnings\n',
    stderr: '',
  });
});

test('it warns about a reference that SKILL.md does not list under References', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description:',
    '  Commands and traps for the demo service. Load it before running or writing a demo test.',
    '---',
    '',
    '## References',
    '',
    '- [HTTP](./references/http.md): a client of a remote service.',
    '',
    '## Details',
    '',
    'See [the database](./references/database.md).',
  ]);

  await ctx.writePage('.claude/skills/demo/references/http.md', ['# HTTP']);
  await ctx.writePage('.claude/skills/demo/references/database.md', ['# Database']);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout:
      '.claude/skills/demo/references/database.md: SKILL.md does not list it under ## References, and no reference listed there links it; add a line there, or a link from one of those references, that names the task that needs it (warning)\n' +
      'check-skill: 1 skills, 0 errors, 1 warnings\n',
    stderr: '',
  });
});

test.each([
  ['an inline link', '- [Search](./search.md)'],
  ['a link to a heading', '- [Search](./search.md#ranking)'],
  ['a reference-style link', '- [Search][search]\n\n[search]: ./search.md'],
])('it accepts a reference that a listed reference holds %s to', async (_case, index) => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description:',
    '  Commands and traps for the demo service. Load it before running or writing a demo test.',
    '---',
    '',
    '## References',
    '',
    '- [Features](./references/features.md): the map of each feature.',
  ]);

  await ctx.writePage('.claude/skills/demo/references/features.md', [index]);
  await ctx.writePage('.claude/skills/demo/references/search.md', ['# Search']);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'check-skill: 1 skills, 0 errors, 0 warnings\n',
    stderr: '',
  });
});

test.each([
  ['more than one link past a listed reference', '- [Search](./search.md)'],
  ['only inside a code block of a listed reference', '```md\n[Ranking](./ranking.md)\n```'],
  ['only inside a code span of a listed reference', 'Write `[Ranking](./ranking.md)`.'],
  ['only inside a comment of a listed reference', '<!-- [Ranking](./ranking.md) -->'],
])('it warns about a reference linked %s', async (_case, index) => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description:',
    '  Commands and traps for the demo service. Load it before running or writing a demo test.',
    '---',
    '',
    '## References',
    '',
    '- [Features](./references/features.md): the map of each feature.',
    '- [Setup](./references/setup.md): how to start the service.',
  ]);

  await ctx.writePage('.claude/skills/demo/references/features.md', [index]);
  await ctx.writePage('.claude/skills/demo/references/setup.md', ['See [search](./search.md).']);
  await ctx.writePage('.claude/skills/demo/references/search.md', ['See [ranking](./ranking.md).']);
  await ctx.writePage('.claude/skills/demo/references/ranking.md', ['# Ranking']);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout:
      '.claude/skills/demo/references/ranking.md: SKILL.md does not list it under ## References, and no reference listed there links it; add a line there, or a link from one of those references, that names the task that needs it (warning)\n' +
      'check-skill: 1 skills, 0 errors, 1 warnings\n',
    stderr: '',
  });
});

test('it warns about a reference linked outside References when References links SKILL.md itself', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description:',
    '  Commands and traps for the demo service. Load it before running or writing a demo test.',
    '---',
    '',
    '```md',
    '## References',
    '',
    '- [Search](./references/search.md)',
    '```',
    '',
    '## References',
    '',
    '- [This skill](./SKILL.md)',
    '',
    '## Details',
    '',
    '<!--',
    '## References',
    '-->',
    '',
    'See [search](./references/search.md).',
  ]);

  await ctx.writePage('.claude/skills/demo/references/search.md', ['# Search']);

  const result = await ctx.run();

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout:
      '.claude/skills/demo/references/search.md: SKILL.md does not list it under ## References, and no reference listed there links it; add a line there, or a link from one of those references, that names the task that needs it (warning)\n' +
      'check-skill: 1 skills, 0 errors, 1 warnings\n',
    stderr: '',
  });
});

test('it warns about a long reference with no contents list', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description:',
    '  Commands and traps for the demo service. Load it before running or writing a demo test.',
    '---',
  ]);

  await ctx.writePage('.claude/skills/demo/references/e2e.md', [
    '# The harness',
    '## Suites',
    ...Array.from({ length: 98 }, () => 'The tool reads one file.'),
    '## Host safety',
  ]);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout:
      '.claude/skills/demo/references/e2e.md: 101 lines with no contents list near the top; open with links to its headings (warning)\n' +
      '.claude/skills/demo/references/e2e.md: SKILL.md does not list it under ## References, and no reference listed there links it; add a line there, or a link from one of those references, that names the task that needs it (warning)\n' +
      'check-skill: 1 skills, 0 errors, 2 warnings\n',
    stderr: '',
  });
});

test('it accepts a long reference that opens with a contents list', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description:',
    '  Commands and traps for the demo service. Load it before running or writing a demo test.',
    '---',
    '',
    '## References',
    '',
    '- [The harness](./references/e2e.md): an end-to-end journey.',
  ]);

  await ctx.writePage('.claude/skills/demo/references/e2e.md', [
    '# The harness',
    '',
    '- [Suites](#suites)',
    '- [Host safety](#host-safety)',
    '',
    '## Suites',
    ...Array.from({ length: 100 }, () => 'The tool reads one file.'),
    '## Host safety',
  ]);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'check-skill: 1 skills, 0 errors, 0 warnings\n',
    stderr: '',
  });
});

test('it passes a reference that links to a sibling reference', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description:',
    '  Commands and traps for the demo service. Load it before running or writing a demo test.',
    '---',
  ]);

  await ctx.writePage('.claude/skills/demo/references/http.md', ['# HTTP']);
  await ctx.writePage('.claude/skills/demo/references/frontend.md', ['See [HTTP](./http.md).']);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout:
      '.claude/skills/demo/references/frontend.md: SKILL.md does not list it under ## References, and no reference listed there links it; add a line there, or a link from one of those references, that names the task that needs it (warning)\n' +
      '.claude/skills/demo/references/http.md: SKILL.md does not list it under ## References, and no reference listed there links it; add a line there, or a link from one of those references, that names the task that needs it (warning)\n' +
      'check-skill: 1 skills, 0 errors, 2 warnings\n',
    stderr: '',
  });
});

test('it warns about a code-formatted path to a repo file, but not a linked one', async () => {
  const ctx = await setupTest();

  await ctx.writePage('src/load-theme.ts', ['export {};']);

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description:',
    '  Commands and traps for the demo service. Load it before running or writing a demo test.',
    '---',
    '',
    'Read `src/load-theme.ts` first.',
    'Then [`loadTheme`](../../../src/load-theme.ts) and [`src/load-theme.ts`](../../../src/load-theme.ts).',
  ]);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout:
      '.claude/skills/demo/SKILL.md:7: `src/load-theme.ts` names a file in the repo; link it instead (warning)\n' +
      'check-skill: 1 skills, 0 errors, 1 warnings\n',
    stderr: '',
  });
});

test('it reads no code-formatted path in a table row as a missing link', async () => {
  const ctx = await setupTest();

  await ctx.writePage('scripts/test-go.sh', ['echo go']);

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description:',
    '  Commands and traps for the demo service. Load it before running or writing a demo test.',
    '---',
    '',
    '| Run   | Command              |',
    '| ----- | -------------------- |',
    '| Go    | `scripts/test-go.sh` |',
  ]);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'check-skill: 1 skills, 0 errors, 0 warnings\n',
    stderr: '',
  });
});

test('it skips a skill that git marks linguist-vendored', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.gitattributes', ['.claude/skills/vendor-db/** linguist-vendored']);
  await ctx.writePage('.claude/skills/vendor-db/SKILL.md', ['# No frontmatter']);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'check-skill: no skills to check\n',
    stderr: '',
  });
});

test('it skips a vendored reference inside a skill it checks', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.gitattributes', [
    '.claude/skills/demo/references/vendor.md linguist-vendored',
  ]);

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description:',
    '  Commands and traps for the demo service. Load it before running or writing a demo test.',
    '---',
  ]);

  await ctx.writePage('.claude/skills/demo/references/vendor.md', ['See [x](y.ts#L1).']);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'check-skill: 1 skills, 0 errors, 0 warnings\n',
    stderr: '',
  });
});

test('it checks only the skill folders it is given', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description:',
    '  Commands and traps for the demo service. Load it before running or writing a demo test.',
    '---',
  ]);

  await ctx.writePage('.claude/skills/broken/SKILL.md', ['# No frontmatter']);

  const result = await ctx.run('.claude/skills/demo');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'check-skill: 1 skills, 0 errors, 0 warnings\n',
    stderr: '',
  });
});

test('it rejects a folder with no SKILL.md', async () => {
  const ctx = await setupTest();

  await ctx.writePage('notes/todo.md', ['# Todo']);

  const result = await ctx.run('notes');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr: 'check-skill: notes has no SKILL.md\n',
  });
});

test('it reads no link inside an HTML comment', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description: Commands for the demo service. Load it before a demo test.',
    '---',
    '',
    '<!-- [an old pointer](../../../src/demo.ts#L12) -->',
    '<!--',
    '[another](../../../src/demo.ts#L40)',
    '-->',
    'Run the demo.',
  ]);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'check-skill: 1 skills, 0 errors, 0 warnings\n',
    stderr: '',
  });
});

test('it reads a link after a comment marker inside inline code', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description: Commands for the demo service. Load it before a demo test.',
    '---',
    '',
    'A repo-sync marker opens with `<!--` on its own line.',
    '',
    'See [the entry](../../../src/demo.ts#L12).',
  ]);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      '.claude/skills/demo/SKILL.md:8: link ../../../src/demo.ts#L12 has a line anchor; name the target in the link text instead\n' +
      'check-skill: 1 skills, 1 errors, 0 warnings\n',
    stderr: '',
  });
});

test('it passes a SKILL.md body of 1,500 words', async () => {
  const ctx = await setupTest();

  await ctx.writePage(
    'skills/demo/SKILL.md',
    buildSkillPageLines({
      name: 'demo',
      description:
        'Commands and traps for the demo service. Load it before running or writing a demo test.',
      bodyWords: 1500,
    }),
  );

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'check-skill: 1 skills, 0 errors, 0 warnings\n',
    stderr: '',
  });
});

test('it warns and passes when a SKILL.md body is over 1,500 words', async () => {
  const ctx = await setupTest();

  await ctx.writePage(
    '.agents/skills/demo/SKILL.md',
    buildSkillPageLines({
      name: 'demo',
      description:
        'Commands and traps for the demo service. Load it before running or writing a demo test.',
      bodyWords: 1505,
    }),
  );

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout:
      '.agents/skills/demo/SKILL.md: body is 1505 words, over 1500; cut it, or move what only some tasks need into a reference (warning)\n' +
      'check-skill: 1 skills, 0 errors, 1 warnings\n',
    stderr: '',
  });
});

test('it fails a SKILL.md body over 1,700 words, and counts no word of the frontmatter', async () => {
  const ctx = await setupTest();

  await ctx.writePage(
    'skills/demo/SKILL.md',
    buildSkillPageLines({
      name: 'demo',
      description:
        'Commands and traps for the demo service. Load it before running or writing a demo test.',
      bodyWords: 1700,
    }),
  );

  await ctx.writePage(
    'skills/other/SKILL.md',
    buildSkillPageLines({
      name: 'other',
      description:
        'Commands and traps for the other service. Load it before running or writing a other test.',
      bodyWords: 1705,
    }),
  );

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      'skills/demo/SKILL.md: body is 1700 words, over 1500; cut it, or move what only some tasks need into a reference (warning)\n' +
      'skills/other/SKILL.md: body is 1705 words, over the limit of 1700; cut it, or move what only some tasks need into a reference\n' +
      'check-skill: 2 skills, 1 errors, 1 warnings\n',
    stderr: '',
  });
});

test.each([
  [
    1505,
    0,
    'skills/demo/SKILL.md: body is 1505 words, over 1500; cut it, or move what only some tasks need into a reference (warning)\n' +
      'check-skill: 1 skills, 0 errors, 1 warnings\n',
  ],
  [
    1705,
    1,
    'skills/demo/SKILL.md: body is 1705 words, over the limit of 1700; cut it, or move what only some tasks need into a reference\n' +
      'check-skill: 1 skills, 1 errors, 0 warnings\n',
  ],
])(
  'it gives a rule set of %i words the same word limits as any skill',
  async (bodyWords, exitCode, stdout) => {
    const ctx = await setupTest();

    await ctx.writePage(
      'skills/demo/SKILL.md',
      buildSkillPageLines({
        name: 'demo',
        description: 'Rules for every demo change. Load it before writing or reviewing one.',
        kind: 'rule-set',
        bodyWords,
      }),
    );

    const result = await ctx.run();

    expect({ exitCode: result.exitCode, stdout: result.stdout }).toStrictEqual({
      exitCode,
      stdout,
    });
  },
);

test.each([
  ['a quoted kind', ['metadata:', '  kind: "rule-set"'], 9],
  [
    'a comment after the metadata key',
    ['metadata: # how the checks treat the skill', '  kind: rule-set'],
    9,
  ],
  [
    'a flow mapping',
    ["metadata: { owner: docs, kind: 'rule-set' } # how the checks treat the skill"],
    8,
  ],
  ['a deeper comment', ['metadata:', '    # The checks read this policy.', '  kind: rule-set'], 10],
  [
    'a comment at the left edge',
    ['metadata:', '# The checks read this policy.', '  kind: rule-set'],
    10,
  ],
])('it reads the rule-set kind from %s', async (_label, metadata, bulletLine) => {
  const ctx = await setupTest();

  await ctx.writePage('skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description:',
    '  Rules for every demo change. Load it before writing or reviewing one.',
    ...metadata,
    '---',
    '',
    '- A kettle boils water before the tea goes in.',
  ]);

  const result = await ctx.run();

  expect(result.stdout).toBe(
    `skills/demo/SKILL.md:${bulletLine}: bullet opens with "A" and a noun; open it with what the agent does, a ban such as "Never", or a condition such as "When" (warning)\n` +
      'check-skill: 1 skills, 0 errors, 1 warnings\n',
  );
});

test.each([
  ['a kind inside a quoted flow value', ["metadata: { note: 'example, kind: rule-set, end' }"]],
  ['a flow mapping of another kind', ['metadata: { kind: guide }']],
  ['a kind inside another metadata value', ['metadata:', '  note: |-', '    kind: rule-set']],
  ['a kind under another key than metadata', ['labels:', '  kind: rule-set']],
])('it reads no rule-set kind from %s', async (_label, metadata) => {
  const ctx = await setupTest();

  await ctx.writePage('skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description:',
    '  Rules for every demo change. Load it before writing or reviewing one.',
    ...metadata,
    '---',
    '',
    '- A kettle boils water before the tea goes in.',
  ]);

  const result = await ctx.run();

  expect(result.stdout).toBe('check-skill: 1 skills, 0 errors, 0 warnings\n');
});

test('it accepts a long reference with fewer than two headings to list', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description:',
    '  Commands and traps for the demo service. Load it before running or writing a demo test.',
    '---',
    '',
    '## References',
    '',
    '- [A worked example](./references/example.md): a message to copy.',
  ]);

  await ctx.writePage('.claude/skills/demo/references/example.md', [
    '# A worked example',
    ...Array.from({ length: 100 }, () => 'The tool reads one file.'),
  ]);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'check-skill: 1 skills, 0 errors, 0 warnings\n',
    stderr: '',
  });
});

test('it reads a bare file name with no folder as a generic name, not a path', async () => {
  const ctx = await setupTest();

  await ctx.writePage('README.md', ['# Demo']);

  await ctx.writePage('.claude/skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description:',
    '  Commands and traps for the demo service. Load it before running or writing a demo test.',
    '---',
    '',
    'Every package gets a `README.md`.',
  ]);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'check-skill: 1 skills, 0 errors, 0 warnings\n',
    stderr: '',
  });
});

test('it exits 2 and checks nothing when git cannot list the files', async () => {
  const ctx = await setupTest();

  await ctx.writePage('.git/index', ['not an index']);

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr: expect.stringContaining('check-skill: git ls-files failed, so no skill was checked\n'),
  });
});

test('it warns on a rule-set bullet that opens with a thing or a label', async () => {
  const ctx = await setupTest();

  await ctx.writePage('skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description:',
    '  Rules for every demo change. Load it before writing or reviewing one.',
    'metadata:',
    '  kind: rule-set',
    '---',
    '',
    '# Demo',
    '',
    '- A kettle boils water before the tea goes in.',
    '- **Each mug** holds one bag.',
    '- `brew.ts` runs the timer.',
    '- Mugs: rinse them first.',
    '- ```timer``` and `` ` `` are inline code spans, not a code fence.',
    '- The kettle cools after the spans above.',
  ]);

  const result = await ctx.run();

  const fix =
    '; open it with what the agent does, a ban such as "Never", or a condition such as "When" (warning)\n';

  expect({ exitCode: result.exitCode, stdout: result.stdout }).toStrictEqual({
    exitCode: 0,
    stdout:
      `skills/demo/SKILL.md:11: bullet opens with "A" and a noun${fix}` +
      `skills/demo/SKILL.md:12: bullet opens with "Each" and a noun${fix}` +
      `skills/demo/SKILL.md:13: bullet opens with a code span and a verb${fix}` +
      `skills/demo/SKILL.md:14: bullet opens with the label "Mugs:"${fix}` +
      `skills/demo/SKILL.md:16: bullet opens with "The" and a noun${fix}` +
      'check-skill: 1 skills, 0 errors, 5 warnings\n',
  });
});

test('it passes a rule-set bullet that opens with an action, a ban or a condition', async () => {
  const ctx = await setupTest();

  await ctx.writePage('skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description:',
    '  Rules for every demo change. Load it before writing or reviewing one.',
    'metadata:',
    '  kind: rule-set',
    '---',
    '',
    '# Demo',
    '',
    '- Boil the water before the tea goes in.',
    '- Never reuse a bag.',
    '- No sugar in the pot.',
    '- When the mug is cold: warm it first.',
    '- `steep`, `pour` and `stir` name each step.',
    '',
    '```text',
    '- A line inside a code block.',
    '```',
    '',
    '- ```text',
    '  - A line inside a code block that opens in a list item.',
    '  - ```',
    '  - The line above stays inside the code block.',
    '  ```',
  ]);

  const result = await ctx.run();

  expect(result.stdout).toBe('check-skill: 1 skills, 0 errors, 0 warnings\n');
});

test('it ignores the bullet openers of a skill that is not a rule set', async () => {
  const ctx = await setupTest();

  await ctx.writePage('skills/demo/SKILL.md', [
    '---',
    'name: demo',
    'description:',
    '  Commands and traps for the demo service. Load it before running a demo test.',
    '---',
    '',
    '# Demo',
    '',
    '- A kettle boils water before the tea goes in.',
  ]);

  const result = await ctx.run();

  expect(result.stdout).toBe('check-skill: 1 skills, 0 errors, 0 warnings\n');
});

test('it exits 2 and asks for a git work tree when run outside one', async () => {
  const ctx = await setupTest();

  const scriptPath = fileURLToPath(new URL('check-skill.sh', import.meta.url));

  const result = await $`bash ${scriptPath}`
    .cwd(ctx.outsideDirectory)
    .env({ PATH: process.env['PATH'], HOME: ctx.outsideDirectory })
    .nothrow()
    .quiet();

  expect({ exitCode: result.exitCode, stderr: result.stderr.toString() }).toStrictEqual({
    exitCode: 2,
    stderr: 'check-skill: run it inside a git work tree, because it lists the files with git\n',
  });
});

test('it uses no construct that bash 3.2 lacks', async () => {
  const ctx = await setupTest();
  const source = await readFile(ctx.scriptPath, 'utf8');

  const code = source
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('#'))
    .join('\n');

  expect({
    associative: /\b(?:declare|local|typeset)\s+-[a-zA-Z]*A/u.test(code),
    mapfile: /\b(?:mapfile|readarray)\b/u.test(code),
    caseChange: /\$\{\w+(?:,,|\^\^)/u.test(code),
    nameReference: /\b(?:declare|local)\s+-[a-zA-Z]*n\b/u.test(code),
    pipeStderr: /\|&|&>>/u.test(code),
  }).toStrictEqual({
    associative: false,
    mapfile: false,
    caseChange: false,
    nameReference: false,
    pipeStderr: false,
  });
});

test('it expands no array that can be empty without a guard', async () => {
  const ctx = await setupTest();
  const source = await readFile(ctx.scriptPath, 'utf8');

  const code = source
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('#'))
    .join('\n');

  expect(code.match(/(?<!\+)"\$\{dirs\[@\]\}"/gu)).toBeNull();
});

test.skipIf(!hasBash32)(
  'it runs under bash 3.2 when no input leaves anything to check',
  async () => {
    const ctx = await setupTest();

    const result = await $`/bin/bash ${ctx.scriptPath}`
      .cwd(ctx.directory)
      .env(ctx.env)
      .nothrow()
      .quiet();

    expect({
      exitCode: result.exitCode,
      stdout: result.stdout.toString(),
      stderr: result.stderr.toString(),
    }).toStrictEqual({ exitCode: 0, stdout: 'check-skill: no skills to check\n', stderr: '' });
  },
);
