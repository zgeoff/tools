import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { $ } from 'bun';
import { nodeFileSystem } from '../../../../scripts/src/ci/node-file-system.ts';
import { runProgram } from '../program/run-program.ts';
import { readPinnedSkillText } from '../test-utils/read-pinned-skill-text.ts';
import { runTestTimeoutsCheck } from './run-test-timeouts-check.ts';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), readRunFolderPrefix('run-test-timeouts-check-')));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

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

  await $`git init --quiet`.cwd(directory).env(env);

  return {
    directory,
    env,
    runCheck: () =>
      runTestTimeoutsCheck({
        cwd: directory,
        env,
        runProgram,
        importModule: (path) => import(path),
      }),
  };
}

test('it passes a repo whose scripts and bunfig keep the default timeout', async () => {
  const ctx = await setupTest();

  await writeFile(
    join(ctx.directory, 'package.json'),
    JSON.stringify({ scripts: { test: 'bun test --timeout=5000' } }),
  );

  await writeFile(join(ctx.directory, 'bunfig.toml'), '[test]\npreload = ["./preload.ts"]\n');

  await $`git add --all`.cwd(ctx.directory).env(ctx.env);
  await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(ctx.directory).env(ctx.env);

  const findings = await ctx.runCheck();

  expect(findings).toStrictEqual([]);
});

test('it holds each test lane script to the limit that rig.config.ts gives its lane', async () => {
  const ctx = await setupTest();

  const defineRigPath = join(
    import.meta.dir,
    '..',
    '..',
    '..',
    'rig',
    'src',
    'config',
    'define-rig.ts',
  );

  await writeFile(
    join(ctx.directory, 'rig.config.ts'),
    `import { defineRig } from ${JSON.stringify(defineRigPath)};\n\nexport default defineRig({ lanes: { kiln: { limit: '5s' }, e2e: { limit: '60s' } } });\n`,
  );

  await writeFile(
    join(ctx.directory, 'package.json'),
    JSON.stringify({
      scripts: {
        'test:kiln': 'bun test --timeout=6000 kiln',
        'test:e2e': 'bun test --timeout=45000 e2e',
      },
    }),
  );

  await $`git add --all`.cwd(ctx.directory).env(ctx.env);
  await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(ctx.directory).env(ctx.env);

  const findings = await ctx.runCheck();

  expect(findings).toStrictEqual([
    {
      path: 'package.json',
      message:
        'script "test:kiln" passes --timeout=6000 to bun test, above the 5000 ms limit of the kiln lane; find its cause in the "Slow tests" section of the testing skill and fix it',
    },
  ]);
});

test('it ignores the lanes option of the oxlint config in a repo with a rig.config.ts', async () => {
  const ctx = await setupTest();

  const defineRigPath = join(
    import.meta.dir,
    '..',
    '..',
    '..',
    'rig',
    'src',
    'config',
    'define-rig.ts',
  );

  await writeFile(
    join(ctx.directory, 'rig.config.ts'),
    `import { defineRig } from ${JSON.stringify(defineRigPath)};\n\nexport default defineRig({ lanes: { kiln: { limit: '5s' } } });\n`,
  );

  await writeFile(
    join(ctx.directory, '.oxlintrc.json'),
    '{ "rules": { "zgeoff/max-test-timeout": ["error", { "lanes": { "kiln": 30000 } }] } }',
  );

  await writeFile(
    join(ctx.directory, 'package.json'),
    JSON.stringify({ scripts: { 'test:kiln': 'bun test --timeout=6000 kiln' } }),
  );

  await $`git add --all`.cwd(ctx.directory).env(ctx.env);
  await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(ctx.directory).env(ctx.env);

  const findings = await ctx.runCheck();

  expect(findings).toStrictEqual([
    {
      path: 'package.json',
      message:
        'script "test:kiln" passes --timeout=6000 to bun test, above the 5000 ms limit of the kiln lane; find its cause in the "Slow tests" section of the testing skill and fix it',
    },
  ]);
});

test('it holds a bunfig.toml in an e2e/ directory to the e2e limit that rig.config.ts gives', async () => {
  const ctx = await setupTest();

  const defineRigPath = join(
    import.meta.dir,
    '..',
    '..',
    '..',
    'rig',
    'src',
    'config',
    'define-rig.ts',
  );

  await writeFile(
    join(ctx.directory, 'rig.config.ts'),
    `import { defineRig } from ${JSON.stringify(defineRigPath)};\n\nexport default defineRig({ lanes: { e2e: { limit: '20s' } } });\n`,
  );

  await mkdir(join(ctx.directory, 'e2e'), { recursive: true });
  await writeFile(join(ctx.directory, 'e2e/bunfig.toml'), '[test]\ntimeout = 25000\n');

  await $`git add --all`.cwd(ctx.directory).env(ctx.env);
  await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(ctx.directory).env(ctx.env);

  const findings = await ctx.runCheck();

  expect(findings).toStrictEqual([
    {
      path: 'e2e/bunfig.toml',
      message:
        '[test] timeout = 25000 applies to every test, above the 20000 ms limit of the e2e lane; find its cause in the "Slow tests" section of the testing skill and fix it',
    },
  ]);
});

test('it throws when the working tree changes the rig.config.ts that HEAD holds', async () => {
  const ctx = await setupTest();

  const defineRigPath = join(
    import.meta.dir,
    '..',
    '..',
    '..',
    'rig',
    'src',
    'config',
    'define-rig.ts',
  );

  await writeFile(
    join(ctx.directory, 'rig.config.ts'),
    `import { defineRig } from ${JSON.stringify(defineRigPath)};\n\nexport default defineRig({ lanes: { kiln: { limit: '5s' } } });\n`,
  );

  await $`git add --all`.cwd(ctx.directory).env(ctx.env);
  await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(ctx.directory).env(ctx.env);

  await writeFile(
    join(ctx.directory, 'rig.config.ts'),
    `import { defineRig } from ${JSON.stringify(defineRigPath)};\n\nexport default defineRig({ lanes: { kiln: { limit: '10s' } } });\n`,
  );

  expect(ctx.runCheck()).rejects.toThrow(
    'rig.config.ts in the working tree differs from HEAD; commit or stash the change',
  );
});

test('it throws with the git error when git cannot compare rig.config.ts with HEAD', async () => {
  const ctx = await setupTest();

  await writeFile(join(ctx.directory, 'rig.config.ts'), 'export default { lanes: [] };\n');

  await $`git add --all`.cwd(ctx.directory).env(ctx.env);
  await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(ctx.directory).env(ctx.env);

  await writeFile(join(ctx.directory, '.git/index'), 'not an index');

  expect(ctx.runCheck()).rejects.toThrow(
    /^git diff --quiet HEAD -- rig\.config\.ts failed: fatal: /u,
  );
});

test('it throws when the default export of rig.config.ts has no lanes', async () => {
  const ctx = await setupTest();

  await writeFile(join(ctx.directory, 'rig.config.ts'), 'export default {};\n');

  await $`git add --all`.cwd(ctx.directory).env(ctx.env);
  await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(ctx.directory).env(ctx.env);

  expect(ctx.runCheck()).rejects.toThrow(
    'cannot read the lanes of rig.config.ts: its default export has no list of lanes',
  );
});

test('it reports each bun test timeout above 5 s in a package script, in both flag forms', async () => {
  const ctx = await setupTest();

  await mkdir(dirname(join(ctx.directory, 'packages/kettle/package.json')), { recursive: true });

  await writeFile(
    join(ctx.directory, 'packages/kettle/package.json'),
    JSON.stringify({
      scripts: {
        test: 'bun run build && bun test --timeout 20000 src',
        'test:slow': 'bun test --timeout=30_000 slow',
      },
    }),
  );

  await $`git add --all`.cwd(ctx.directory).env(ctx.env);
  await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(ctx.directory).env(ctx.env);

  const findings = await ctx.runCheck();

  expect(findings).toStrictEqual([
    {
      path: 'packages/kettle/package.json',
      message:
        'script "test" passes --timeout=20000 to bun test, above the 5000 ms limit of the unit lane; find its cause in the "Slow tests" section of the testing skill and fix it',
    },
    {
      path: 'packages/kettle/package.json',
      message:
        'script "test:slow" passes --timeout=30000 to bun test, above the 5000 ms limit of the unit lane; find its cause in the "Slow tests" section of the testing skill and fix it',
    },
  ]);
});

test('it leaves a --timeout of a command other than bun test alone', async () => {
  const ctx = await setupTest();

  await writeFile(
    join(ctx.directory, 'package.json'),
    JSON.stringify({
      scripts: { test: 'wait-on --timeout 60000 tcp:3000 && bun test' },
    }),
  );

  await $`git add --all`.cwd(ctx.directory).env(ctx.env);
  await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(ctx.directory).env(ctx.env);

  const findings = await ctx.runCheck();

  expect(findings).toStrictEqual([]);
});

test('it reports a bun test that a wrapper script runs', async () => {
  const ctx = await setupTest();

  await writeFile(
    join(ctx.directory, 'package.json'),
    JSON.stringify({
      scripts: { 'test:daemon': 'bash scripts/with-home.sh bun test --timeout 20000 e2e' },
    }),
  );

  await $`git add --all`.cwd(ctx.directory).env(ctx.env);
  await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(ctx.directory).env(ctx.env);

  const findings = await ctx.runCheck();

  expect(findings).toStrictEqual([
    {
      path: 'package.json',
      message:
        'script "test:daemon" passes --timeout=20000 to bun test, above the 5000 ms limit of the unit lane; find its cause in the "Slow tests" section of the testing skill and fix it',
    },
  ]);
});

test.each([
  ['a quoted name pattern', 'bun test --test-name-pattern "--timeout=30000"'],
  ['an echo of the command', 'echo "bun test --timeout=30000"'],
  ['an unquoted echo of the command', 'echo bun test --timeout=30000 && bun test'],
  ['a printf of the command', "CI=1 printf '%s' bun test --timeout=30000"],
  ['a double-quoted echo of the command', '"echo" bun test --timeout=30000 && bun test'],
  ['a single-quoted echo of the command', "'echo' bun test --timeout=30000 && bun test"],
  ['a single-quoted printf of the command', "'printf' '%s' bun test --timeout=30000"],
  ['a short name pattern', "bun test -t '--timeout 30000'"],
  ['a file filter after the option terminator', "bun test -- '--timeout=30000'"],
  ['a quoted value under the limit', 'bun test --timeout="5000"'],
  ['a single-quoted value under the limit', "bun test --timeout '4000'"],
  ['an empty value, which Bun runs with the default timeout', 'bun test --timeout= src'],
  ['a value that Bun refuses', 'bun test --timeout=1e5'],
  ['a spaced value of an option before the subcommand', 'bun --cwd packages test --timeout=30000'],
])('it leaves %s alone', async (_, command) => {
  const ctx = await setupTest();

  await writeFile(
    join(ctx.directory, 'package.json'),
    JSON.stringify({ scripts: { test: command } }),
  );

  await $`git add --all`.cwd(ctx.directory).env(ctx.env);
  await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(ctx.directory).env(ctx.env);

  const findings = await ctx.runCheck();

  expect(findings).toStrictEqual([]);
});

test.each([
  ['its command words are quoted', `"bun" 'test' --timeout=30000`],
  ['its timeout value is double-quoted', 'bun test --timeout="30000"'],
  ['its timeout value is single-quoted', "bun test --timeout='30000'"],
  ['its separate timeout value is single-quoted', "bun test --timeout '30000'"],
  ['its whole flag is quoted', `bun test "--timeout=30000"`],
  ['its flag is escaped', String.raw`bun test \--timeout=30000`],
  ['its flag follows a name pattern', 'bun test -t slow --timeout=30000'],
  ['an option comes before its subcommand', 'bun --no-env-file test --timeout=30000'],
  ['options with values come before its subcommand', 'bun --cwd=pkg --smol test --timeout=30000'],
  ['a newline ends the echo before it', 'echo prepare\nbun test --timeout=30000'],
])('it reports a bun test when %s', async (_, command) => {
  const ctx = await setupTest();

  await writeFile(
    join(ctx.directory, 'package.json'),
    JSON.stringify({ scripts: { test: command } }),
  );

  await $`git add --all`.cwd(ctx.directory).env(ctx.env);
  await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(ctx.directory).env(ctx.env);

  const findings = await ctx.runCheck();

  expect(findings).toStrictEqual([
    {
      path: 'package.json',
      message:
        'script "test" passes --timeout=30000 to bun test, above the 5000 ms limit of the unit lane; find its cause in the "Slow tests" section of the testing skill and fix it',
    },
  ]);
});

test.each([
  [
    'bun test "--timeout=20000"',
    'script "test" passes --timeout=20000 to bun test, above the 5000 ms limit of the unit lane; find its cause in the "Slow tests" section of the testing skill and fix it',
  ],
  [
    'bun test --timeout=0',
    'script "test" passes --timeout=0 to bun test, which turns the timeout off, past the 5000 ms limit of the unit lane; find its cause in the "Slow tests" section of the testing skill and fix it',
  ],
  [
    'bun test --timeout 0_0 src',
    'script "test" passes --timeout=0 to bun test, which turns the timeout off, past the 5000 ms limit of the unit lane; find its cause in the "Slow tests" section of the testing skill and fix it',
  ],
])('it reports the script %p', async (command, message) => {
  const ctx = await setupTest();

  await writeFile(
    join(ctx.directory, 'package.json'),
    JSON.stringify({ scripts: { test: command } }),
  );

  await $`git add --all`.cwd(ctx.directory).env(ctx.env);
  await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(ctx.directory).env(ctx.env);

  const findings = await ctx.runCheck();

  expect(findings).toStrictEqual([{ path: 'package.json', message }]);
});

test('it exempts test:related', async () => {
  const ctx = await setupTest();

  await writeFile(
    join(ctx.directory, 'package.json'),
    JSON.stringify({ scripts: { 'test:related': 'bun test --timeout=15000' } }),
  );

  await $`git add --all`.cwd(ctx.directory).env(ctx.env);
  await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(ctx.directory).env(ctx.env);

  const findings = await ctx.runCheck();

  expect(findings).toStrictEqual([]);
});

test('it gives a lane in the array form of the lanes option a 15 s limit', async () => {
  const ctx = await setupTest();

  await writeFile(
    join(ctx.directory, '.oxlintrc.json'),
    '{\n  // the binary suites run against a built daemon\n  "rules": { "zgeoff/max-test-timeout": ["error", { "lanes": ["binary"] }] },\n}\n',
  );

  await writeFile(
    join(ctx.directory, 'package.json'),
    JSON.stringify({
      scripts: {
        'test:binary': 'bun test --timeout 15000 e2e/daemon-*.test.ts',
        'test:binary:slow': 'bun test --timeout 15001 e2e/daemon-*.test.ts',
      },
    }),
  );

  await $`git add --all`.cwd(ctx.directory).env(ctx.env);
  await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(ctx.directory).env(ctx.env);

  const findings = await ctx.runCheck();

  expect(findings).toStrictEqual([
    {
      path: 'package.json',
      message:
        'script "test:binary:slow" passes --timeout=15001 to bun test, above the 5000 ms limit of the unit lane; find its cause in the "Slow tests" section of the testing skill and fix it',
    },
  ]);
});

test('it reads the limit of a lane that the object form of the lanes option declares', async () => {
  const ctx = await setupTest();

  await writeFile(
    join(ctx.directory, '.oxlintrc.json'),
    '{ "rules": { "zgeoff/max-test-timeout": ["error", { "lanes": { "kvm": 60000, "e2e": 30000 } }] } }\n',
  );

  await writeFile(
    join(ctx.directory, 'package.json'),
    JSON.stringify({
      scripts: {
        'test:kvm': 'bun test --timeout=60000 .kvm.test.ts',
        'test:e2e': 'bun test --timeout=30001 e2e',
      },
    }),
  );

  await $`git add --all`.cwd(ctx.directory).env(ctx.env);
  await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(ctx.directory).env(ctx.env);

  const findings = await ctx.runCheck();

  expect(findings).toStrictEqual([
    {
      path: 'package.json',
      message:
        'script "test:e2e" passes --timeout=30001 to bun test, above the 30000 ms limit of the e2e lane; find its cause in the "Slow tests" section of the testing skill and fix it',
    },
  ]);
});

test('it holds the same lane limits as the Lanes table in the shared testing skill', async () => {
  const ctx = await setupTest();

  const markdown = await readPinnedSkillText(
    nodeFileSystem,
    join(import.meta.dir, '..', '..', '..', '..'),
    'skills/testing/references/slow-tests.md',
  );

  const rows = [
    ...markdown.matchAll(/^\| (?<lane>[a-z0-9-]+) +\| [^|]+\| (?<seconds>\d+) s +\|/gmu),
  ].map((match) => ({
    script: match.groups?.['lane'] === 'unit' ? 'test' : `test:${match.groups?.['lane']}`,
    limitMs: Number(match.groups?.['seconds']) * 1000,
  }));

  const scripts = rows.flatMap((row): [string, string][] => [
    [row.script, `bun test --timeout=${row.limitMs}`],
    [`${row.script}:over`, `bun test --timeout=${row.limitMs + 1}`],
  ]);

  await writeFile(
    join(ctx.directory, 'package.json'),
    JSON.stringify({ scripts: Object.fromEntries(scripts) }),
  );

  await $`git add --all`.cwd(ctx.directory).env(ctx.env);
  await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(ctx.directory).env(ctx.env);

  const findings = await ctx.runCheck();

  expect(rows.length).toBe(7);

  expect(findings.map((finding) => finding.message.split(' ')[1])).toIncludeSameMembers(
    rows.map((row) => `"${row.script}:over"`),
  );
});

test('it reports a lane script that the lanes option does not declare', async () => {
  const ctx = await setupTest();

  await writeFile(
    join(ctx.directory, '.oxlintrc.json'),
    '{ "rules": { "zgeoff/max-test-timeout": "error" } }\n',
  );

  await writeFile(
    join(ctx.directory, 'package.json'),
    JSON.stringify({
      scripts: { 'test:binary': 'bun test --timeout 20000 e2e/daemon-*.test.ts' },
    }),
  );

  await $`git add --all`.cwd(ctx.directory).env(ctx.env);
  await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(ctx.directory).env(ctx.env);

  const findings = await ctx.runCheck();

  expect(findings).toStrictEqual([
    {
      path: 'package.json',
      message:
        'script "test:binary" passes --timeout=20000 to bun test, above the 5000 ms limit of the unit lane; find its cause in the "Slow tests" section of the testing skill and fix it',
    },
  ]);
});

test('it reports a bunfig.toml whose test timeout is above 5 s', async () => {
  const ctx = await setupTest();

  await mkdir(dirname(join(ctx.directory, 'libs/db/bunfig.toml')), { recursive: true });
  await writeFile(join(ctx.directory, 'libs/db/bunfig.toml'), '[test]\ntimeout = 30000\n');

  await $`git add --all`.cwd(ctx.directory).env(ctx.env);
  await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(ctx.directory).env(ctx.env);

  const findings = await ctx.runCheck();

  expect(findings).toStrictEqual([
    {
      path: 'libs/db/bunfig.toml',
      message:
        '[test] timeout = 30000 applies to every test, above the 5000 ms limit of the unit lane; find its cause in the "Slow tests" section of the testing skill and fix it',
    },
  ]);
});

test('it reports a bunfig.toml whose test timeout of 0 turns the timeout off, and passes one within the limit', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, 'libs/db'), { recursive: true });
  await writeFile(join(ctx.directory, 'libs/db/bunfig.toml'), '[test]\ntimeout = 0\n');
  await mkdir(join(ctx.directory, 'libs/api'), { recursive: true });
  await writeFile(join(ctx.directory, 'libs/api/bunfig.toml'), '[test]\ntimeout = 4000\n');

  await $`git add --all`.cwd(ctx.directory).env(ctx.env);
  await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(ctx.directory).env(ctx.env);

  const findings = await ctx.runCheck();

  expect(findings).toStrictEqual([
    {
      path: 'libs/db/bunfig.toml',
      message:
        '[test] timeout = 0 applies to every test, which turns the timeout off, past the 5000 ms limit of the unit lane; find its cause in the "Slow tests" section of the testing skill and fix it',
    },
  ]);
});

test('it reads a bunfig.toml in an e2e/ directory against the e2e limit', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, 'apps/web/e2e'), { recursive: true });
  await writeFile(join(ctx.directory, 'apps/web/package.json'), '{}');
  await writeFile(join(ctx.directory, 'apps/web/e2e/bunfig.toml'), '[test]\ntimeout = 15000\n');
  await mkdir(join(ctx.directory, 'apps/web-e2e'), { recursive: true });
  await writeFile(join(ctx.directory, 'apps/web-e2e/package.json'), '{}');
  await writeFile(join(ctx.directory, 'apps/web-e2e/bunfig.toml'), '[test]\ntimeout = 20000\n');

  await $`git add --all`.cwd(ctx.directory).env(ctx.env);
  await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(ctx.directory).env(ctx.env);

  const findings = await ctx.runCheck();

  expect(findings).toStrictEqual([
    {
      path: 'apps/web-e2e/bunfig.toml',
      message:
        '[test] timeout = 20000 applies to every test, above the 15000 ms limit of the e2e lane; find its cause in the "Slow tests" section of the testing skill and fix it',
    },
  ]);
});

test('it reads a bunfig.toml in an evals/ directory against the unit limit', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, 'evals'), { recursive: true });
  await writeFile(join(ctx.directory, 'evals/bunfig.toml'), '[test]\ntimeout = 6000\n');

  await $`git add --all`.cwd(ctx.directory).env(ctx.env);
  await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(ctx.directory).env(ctx.env);

  const findings = await ctx.runCheck();

  expect(findings).toStrictEqual([
    {
      path: 'evals/bunfig.toml',
      message:
        '[test] timeout = 6000 applies to every test, above the 5000 ms limit of the unit lane; find its cause in the "Slow tests" section of the testing skill and fix it',
    },
  ]);
});

test('it reports an oxlint config that turns a timeout rule off or down to a warning without a floor', async () => {
  const ctx = await setupTest();

  await writeFile(
    join(ctx.directory, '.oxlintrc.json'),
    [
      '{',
      '  "rules": { "zgeoff/max-test-timeout": ["error", { "lanes": { "kvm": 60000 } }] },',
      '  "overrides": [',
      '    {',
      '      "files": ["legacy/**"],',
      '      "rules": {',
      '        "zgeoff/max-test-timeout": "off",',
      '        // the restore suite waits on a real snapshot: 48 s on CI',
      '        "zgeoff/no-test-sleep": "off",',
      '      },',
      '    },',
      '    {',
      '      "files": ["restore/**"],',
      '      // the restore suite waits on a real snapshot: 48 s on CI',
      '      "rules": { "zgeoff/max-test-timeout": "off" },',
      '    },',
      '  ],',
      '}',
      '',
    ].join('\n'),
  );

  await mkdir(join(ctx.directory, 'packages/kettle'), { recursive: true });

  await writeFile(
    join(ctx.directory, 'packages/kettle/.oxlintrc.json'),
    [
      '{',
      '  // "zgeoff/max-test-timeout": "off",',
      '  "rules": { "zgeoff/max-test-timeout": 0 },',
      '}',
      '',
    ].join('\n'),
  );

  await $`git add --all`.cwd(ctx.directory).env(ctx.env);
  await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(ctx.directory).env(ctx.env);

  const findings = await ctx.runCheck();

  expect(findings).toStrictEqual([
    {
      path: '.oxlintrc.json',
      message:
        'line 7 turns zgeoff/max-test-timeout off or down to a warning; fix the slow test, or give the setting a comment with "floor:" and the evidence that the time cannot move, as the "Slow tests" section of the testing skill describes',
    },
    {
      path: '.oxlintrc.json',
      message:
        'line 15 turns zgeoff/max-test-timeout off or down to a warning; fix the slow test, or give the setting a comment with "floor:" and the evidence that the time cannot move, as the "Slow tests" section of the testing skill describes',
    },
    {
      path: 'packages/kettle/.oxlintrc.json',
      message:
        'line 3 turns zgeoff/max-test-timeout off or down to a warning; fix the slow test, or give the setting a comment with "floor:" and the evidence that the time cannot move, as the "Slow tests" section of the testing skill describes',
    },
  ]);
});

test('it reports a setting whose comment names only a ticket', async () => {
  const ctx = await setupTest();

  await writeFile(
    join(ctx.directory, '.oxlintrc.json'),
    [
      '{',
      '  "overrides": [',
      '    // the restore suite waits on a real snapshot, OPS-212',
      '    { "files": ["restore/**"], "rules": { "zgeoff/max-test-timeout": "off" } },',
      '  ],',
      '}',
      '',
    ].join('\n'),
  );

  await $`git add --all`.cwd(ctx.directory).env(ctx.env);
  await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(ctx.directory).env(ctx.env);

  const findings = await ctx.runCheck();

  expect(findings).toStrictEqual([
    {
      path: '.oxlintrc.json',
      message:
        'line 4 turns zgeoff/max-test-timeout off or down to a warning; fix the slow test, or give the setting a comment with "floor:" and the evidence that the time cannot move, as the "Slow tests" section of the testing skill describes',
    },
  ]);
});

test('it accepts a setting whose override names a floor in its own comment', async () => {
  const ctx = await setupTest();

  await writeFile(
    join(ctx.directory, '.oxlintrc.json'),
    [
      '{',
      '  "overrides": [',
      '    // floor: the restore suite waits on a real snapshot, 48 s on CI',
      '    {',
      '      "files": ["restore/**"],',
      '      "rules": { "zgeoff/max-test-timeout": "off" },',
      '    },',
      '    {',
      '      "files": ["legacy/**"],',
      '      "rules": {',
      '        "zgeoff/no-test-sleep": "off", // no floor here',
      '        "zgeoff/max-test-timeout": "warn",',
      '      },',
      '    },',
      '    {',
      '      "files": ["boot/**"],',
      '      // each test boots two VMs: 48 s on CI; floor: two VM boots plus a restore',
      '      "rules": { "zgeoff/max-test-timeout": "off" },',
      '    },',
      '    {',
      '      "files": ["mount/**"],',
      '      // floor:',
      '      "rules": { "zgeoff/max-test-timeout": "off" },',
      '    },',
      '    {',
      '      "files": ["snapshot/**"],',
      '      /* floor:',
      '       *',
      '       */',
      '      "rules": { "zgeoff/max-test-timeout": "off" },',
      '    },',
      '  ],',
      '}',
      '',
    ].join('\n'),
  );

  await $`git add --all`.cwd(ctx.directory).env(ctx.env);
  await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(ctx.directory).env(ctx.env);

  const findings = await ctx.runCheck();

  expect(findings).toStrictEqual([
    {
      path: '.oxlintrc.json',
      message:
        'line 12 turns zgeoff/max-test-timeout off or down to a warning; fix the slow test, or give the setting a comment with "floor:" and the evidence that the time cannot move, as the "Slow tests" section of the testing skill describes',
    },
    {
      path: '.oxlintrc.json',
      message:
        'line 23 turns zgeoff/max-test-timeout off or down to a warning; fix the slow test, or give the setting a comment with "floor:" and the evidence that the time cannot move, as the "Slow tests" section of the testing skill describes',
    },
    {
      path: '.oxlintrc.json',
      message:
        'line 30 turns zgeoff/max-test-timeout off or down to a warning; fix the slow test, or give the setting a comment with "floor:" and the evidence that the time cannot move, as the "Slow tests" section of the testing skill describes',
    },
  ]);
});

test('it reads the files as HEAD holds them, not the working tree', async () => {
  const ctx = await setupTest();

  await writeFile(
    join(ctx.directory, 'package.json'),
    JSON.stringify({ scripts: { test: 'bun test' } }),
  );

  await $`git add --all`.cwd(ctx.directory).env(ctx.env);
  await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(ctx.directory).env(ctx.env);

  await writeFile(
    join(ctx.directory, 'package.json'),
    JSON.stringify({ scripts: { test: 'bun test --timeout=20000' } }),
  );

  const findings = await ctx.runCheck();

  expect(findings).toStrictEqual([]);
});

test('it throws with the path of a package.json that is not JSON', async () => {
  const ctx = await setupTest();

  await writeFile(join(ctx.directory, 'package.json'), '{ "scripts": ');

  await $`git add --all`.cwd(ctx.directory).env(ctx.env);
  await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(ctx.directory).env(ctx.env);

  expect(ctx.runCheck()).rejects.toThrow('cannot parse package.json');
});

test('it exits 1 and prints each finding when run as a script', async () => {
  const ctx = await setupTest();

  await writeFile(join(ctx.directory, 'bunfig.toml'), '[test]\ntimeout = 30000\n');

  await $`git add --all`.cwd(ctx.directory).env(ctx.env);
  await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(ctx.directory).env(ctx.env);

  const result = await $`bun ${join(import.meta.dir, 'run-test-timeouts-check.ts')}`
    .cwd(ctx.directory)
    .env(ctx.env)
    .nothrow()
    .quiet();

  expect(result.exitCode).toBe(1);

  expect(result.stdout.toString()).toBe(
    'bunfig.toml: [test] timeout = 30000 applies to every test, above the 5000 ms limit of the unit lane; find its cause in the "Slow tests" section of the testing skill and fix it\n',
  );
});

test('it exits 2 and names the file when run as a script on a package.json that is not JSON', async () => {
  const ctx = await setupTest();

  await writeFile(join(ctx.directory, 'package.json'), '{ "scripts": ');

  await $`git add --all`.cwd(ctx.directory).env(ctx.env);
  await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(ctx.directory).env(ctx.env);

  const result = await $`bun ${join(import.meta.dir, 'run-test-timeouts-check.ts')}`
    .cwd(ctx.directory)
    .env(ctx.env)
    .nothrow()
    .quiet();

  expect(result.exitCode).toBe(2);
  expect(result.stdout.toString()).toBe('');
  expect(result.stderr.toString()).toStartWith('test-timeouts: cannot parse package.json: ');
});

test('it exits 2 and gives the reason when run as a script on a rig.config.ts with no lanes', async () => {
  const ctx = await setupTest();

  await writeFile(join(ctx.directory, 'rig.config.ts'), 'export default {};\n');

  await $`git add --all`.cwd(ctx.directory).env(ctx.env);
  await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(ctx.directory).env(ctx.env);

  const result = await $`bun ${join(import.meta.dir, 'run-test-timeouts-check.ts')}`
    .cwd(ctx.directory)
    .env(ctx.env)
    .nothrow()
    .quiet();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr:
      'test-timeouts: cannot read the lanes of rig.config.ts: its default export has no list of lanes\n',
  });
});
