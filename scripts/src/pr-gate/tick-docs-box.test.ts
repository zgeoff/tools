import { expect, test } from 'bun:test';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { RunCommand } from '../ci/run-command.ts';
import { createScriptRun } from '../test-utils/create-script-run.ts';
import { createStubCommand } from '../test-utils/create-stub-command.ts';
import { tickDocsBox } from './tick-docs-box.ts';

interface SetupOptions {
  readonly docs: 'passed' | 'failed' | 'not-run';

  readonly body: string | null;

  readonly head?: string;

  // The head after the first read of it, for a head that moves during the run.
  readonly headLater?: string;
}

function setupTest(options: SetupOptions) {
  const argvs: (readonly string[])[] = [];

  const files = new Map<string, string>();

  let headReads = 0;
  const printed: string[] = [];

  const runCommand: RunCommand = (argv) => {
    argvs.push(argv);

    let stdout = '';

    if (argv.includes('.head.sha')) {
      headReads += 1;
      stdout = `${headReads === 1 ? (options.head ?? 'sha1') : (options.headLater ?? options.head ?? 'sha1')}\n`;
    } else if (argv.includes('.body // "" | @json')) {
      stdout = `${JSON.stringify(options.body ?? '')}\n`;
    }

    return Promise.resolve({ exitCode: 0, stdout, stderr: '' });
  };

  const run = () =>
    tickDocsBox({
      cwd: '/work',
      env: {
        REPO: 'acme/widgets',
        PR_NUMBER: '7',
        RUN_SHA: 'sha1',
        RESULTS_FILE: '/r.json',
        RUNNER_TEMP: '/tmp/run',
      },
      runCommand,
      readText: () =>
        Promise.resolve(
          JSON.stringify({
            version: 1,
            checks: [],
            docs: options.docs,
            gitleaksCount: 0,
            gitleaks: [],
          }),
        ),
      writeText: (path, text) => {
        files.set(path, text);

        return Promise.resolve();
      },
      writeOutput: (text) => {
        printed.push(text);
      },
    });

  const readEdits = () => argvs.filter((argv) => argv[1] === 'pr');

  return { argvs, files, printed, run, readEdits };
}

test('it ticks the box and writes the body back when the docs checks passed', async () => {
  const ctx = setupTest({ docs: 'passed', body: '- [ ] chex\n' });

  await ctx.run();

  expect({ edits: ctx.readEdits(), body: ctx.files.get('/tmp/run/body-after.md') }).toStrictEqual({
    edits: [
      ['gh', 'pr', 'edit', '7', '--repo', 'acme/widgets', '--body-file', '/tmp/run/body-after.md'],
    ],
    body: '- [x] chex\n',
  });
});

test('it unticks the box when the docs checks failed', async () => {
  const ctx = setupTest({ docs: 'failed', body: '- [x] chex\n' });

  await ctx.run();

  expect(ctx.files.get('/tmp/run/body-after.md')).toBe('- [ ] chex\n');
});

test('it leaves the box and reads nothing when the docs checks did not run', async () => {
  const ctx = setupTest({ docs: 'not-run', body: '- [x] chex\n' });

  await ctx.run();

  expect(ctx.argvs).toStrictEqual([]);
});

test('it leaves the body alone when the box already shows the result', async () => {
  const ctx = setupTest({ docs: 'passed', body: '- [x] chex\n' });

  await ctx.run();

  expect(ctx.readEdits()).toStrictEqual([]);
});

test('it handles a null body', async () => {
  const ctx = setupTest({ docs: 'passed', body: null });

  await ctx.run();

  expect(ctx.readEdits()).toStrictEqual([]);
});

test('it writes nothing when the pull request head moved', async () => {
  const ctx = setupTest({ docs: 'passed', body: '- [ ] chex\n', head: 'sha2' });

  await ctx.run();

  expect({ edits: ctx.readEdits(), files: [...ctx.files.keys()] }).toStrictEqual({
    edits: [],
    files: [],
  });
});

test('it writes nothing when the head moves after the body is read', async () => {
  const ctx = setupTest({ docs: 'passed', body: '- [ ] chex\n', headLater: 'sha2' });

  await ctx.run();

  expect({ edits: ctx.readEdits(), files: [...ctx.files.keys()] }).toStrictEqual({
    edits: [],
    files: [],
  });
});

test('it fails with a message that points to the docs failures when the docs checks failed', async () => {
  const ctx = setupTest({ docs: 'failed', body: '- [x] chex\n' });

  const exitCode = await ctx.run();

  expect({ exitCode, printed: ctx.printed.join('') }).toStrictEqual({
    exitCode: 1,
    printed:
      '::error::The docs checks failed, so the chex box is unticked. Fix what the Check docs step lists.\n',
  });
});

test('it passes when the docs checks passed', async () => {
  const ctx = setupTest({ docs: 'passed', body: '- [ ] chex\n' });

  const exitCode = await ctx.run();

  expect(exitCode).toBe(0);
});

test('it unticks the box and fails when run as a script with failed docs checks', async () => {
  const run = await createScriptRun(join(import.meta.dir, 'tick-docs-box.ts'));

  await createStubCommand(run.directory, 'gh', [
    { contains: '.head.sha', stdout: 'sha1\n' },
    { contains: '@json', stdout: '"- [x] chex\\n"\n' },
  ]);

  const resultsFile = join(run.directory, 'results.json');

  await writeFile(
    resultsFile,
    JSON.stringify({ version: 1, checks: [], docs: 'failed', gitleaksCount: 0, gitleaks: [] }),
  );

  const result = await run.runScript({
    REPO: 'acme/widgets',
    PR_NUMBER: '7',
    RUN_SHA: 'sha1',
    RESULTS_FILE: resultsFile,
    RUNNER_TEMP: run.directory,
  });

  expect({
    exitCode: result.exitCode,
    body: await readFile(join(run.directory, 'body-after.md'), 'utf8'),
  }).toStrictEqual({ exitCode: 1, body: '- [ ] chex\n' });
});
