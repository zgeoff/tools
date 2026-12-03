import { expect, test } from 'bun:test';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { RunCommand } from '../ci/run-command.ts';
import { createScriptRun } from '../test-utils/create-script-run.ts';
import { createStubCommand } from '../test-utils/create-stub-command.ts';
import { formatMarker, postFindings } from './post-findings.ts';

interface SetupOptions {
  readonly head?: string;

  // The head after the first read of it, for a head that moves during the run.
  readonly headLater?: string;

  // The bodies of the comments the pull request already has.
  readonly comments?: readonly string[];

  readonly results?: unknown;
}

function setupTest(options: SetupOptions = {}) {
  const finding = { file: 'src/a.ts', startLine: 3, ruleId: 'generic-api-key', commit: 'abc123' };
  const argvs: (readonly string[])[] = [];
  const summary: string[] = [];
  const printed: string[] = [];

  const results = options.results ?? {
    version: 1,
    checks: [],
    docs: 'not-run',
    gitleaksCount: 1,
    gitleaks: [finding],
  };

  let headReads = 0;

  const runCommand: RunCommand = (argv) => {
    argvs.push(argv);

    let stdout = '';

    if (argv.includes('.head.sha')) {
      headReads += 1;
      stdout = `${headReads === 1 ? (options.head ?? 'sha1') : (options.headLater ?? options.head ?? 'sha1')}\n`;
    } else if (argv.includes('--paginate')) {
      stdout = (options.comments ?? []).map((body) => `${JSON.stringify(body)}\n`).join('');
    }

    return Promise.resolve({ exitCode: 0, stdout, stderr: '' });
  };

  const run = (env: Record<string, string> = {}) =>
    postFindings({
      cwd: '/work',
      env: {
        REPO: 'acme/widgets',
        PR_NUMBER: '7',
        RUN_SHA: 'sha1',
        FORK: 'false',
        RESULTS_FILE: '/r.json',
        GITHUB_STEP_SUMMARY: '/summary',
        ...env,
      },
      runCommand,
      readText: () => Promise.resolve(JSON.stringify(results)),
      appendText: (_path, text) => {
        summary.push(text);

        return Promise.resolve();
      },
      writeOutput: (text) => {
        printed.push(text);
      },
    });

  const readPosts = () => argvs.filter((argv) => argv.includes('-f'));

  return { finding, argvs, summary, printed, run, readPosts };
}

test('it posts one comment per finding, with a marker, as an argument', async () => {
  const ctx = setupTest();

  await ctx.run();

  const [post] = ctx.readPosts();

  expect({
    count: ctx.readPosts().length,
    argv: post?.slice(0, 4),
    hasMarker: post?.at(-1)?.startsWith(`body=${formatMarker(ctx.finding)}`),
  }).toStrictEqual({
    count: 1,
    argv: ['gh', 'api', 'repos/acme/widgets/issues/7/comments', '-f'],
    hasMarker: true,
  });
});

test('it posts a finding once when two comments of the page hold its marker already', async () => {
  const ctx = setupTest({
    comments: ['hello', '<!-- gitleaks:generic-api-key:src%2Fa.ts:3:abc123 -->\nold text'],
  });

  await ctx.run();

  expect(ctx.readPosts()).toStrictEqual([]);
});

test('it posts a finding that the report lists twice once', async () => {
  const finding = { file: 'src/a.ts', startLine: 3, ruleId: 'generic-api-key', commit: 'abc123' };

  const ctx = setupTest({
    results: {
      version: 1,
      checks: [],
      docs: 'not-run',
      gitleaksCount: 2,
      gitleaks: [finding, finding],
    },
  });

  await ctx.run();

  expect(ctx.readPosts()).toHaveLength(1);
});

test('it writes nothing when the pull request head moved', async () => {
  const ctx = setupTest({ head: 'sha2' });

  const exitCode = await ctx.run();

  expect({
    exitCode,
    calls: ctx.argvs.length,
    posts: ctx.readPosts(),
    summary: ctx.summary,
  }).toStrictEqual({
    exitCode: 0,
    calls: 1,
    posts: [],
    summary: [],
  });

  expect(ctx.printed.join('')).toContain('moved');
});

test('it writes the findings to the job summary on a fork, and comments nothing', async () => {
  const ctx = setupTest();

  await ctx.run({ FORK: 'true' });

  expect({
    posts: ctx.readPosts(),
    summary: ctx.summary.join('').includes('src/a.ts'),
  }).toStrictEqual({
    posts: [],
    summary: true,
  });
});

test.each([
  ['a command substitution', '$(touch /tmp/x).ts'],
  ['a backtick', 'a`id`.ts'],
  ['a control character', 'a\nb.ts'],
  ['a lone surrogate', 'a\uD800b.ts'],
])('it posts nothing from results with %s in a file name', async (_name, file) => {
  const ctx = setupTest({
    results: {
      version: 1,
      checks: [],
      docs: 'not-run',
      gitleaksCount: 1,
      gitleaks: [{ file, startLine: 3, ruleId: 'generic-api-key', commit: 'abc123' }],
    },
  });

  await ctx.run();

  expect({ calls: ctx.argvs, posts: ctx.readPosts() }).toStrictEqual({ calls: [], posts: [] });
});

test('it escapes the markup of a file name in the comment, and passes it as one argument', async () => {
  const ctx = setupTest({
    results: {
      version: 1,
      checks: [],
      docs: 'not-run',
      gitleaksCount: 1,
      gitleaks: [{ file: '<b>&.ts', startLine: 3, ruleId: 'generic-api-key', commit: 'abc123' }],
    },
  });

  await ctx.run();

  const [post] = ctx.readPosts();
  const body = post?.at(-1) ?? '';

  expect({
    escaped: body.includes('&lt;b&gt;&amp;.ts'),
    raw: body.includes('<b>'),
    count: post?.length,
  }).toStrictEqual({
    escaped: true,
    raw: false,
    count: 5,
  });
});

test('it posts nothing when the head moves after the comments are listed', async () => {
  const ctx = setupTest({ headLater: 'sha2' });

  await ctx.run();

  expect({ posts: ctx.readPosts(), printed: ctx.printed.join('').includes('moved') }).toStrictEqual(
    {
      posts: [],
      printed: true,
    },
  );
});

test('it warns when the results hold fewer findings than gitleaks found', async () => {
  const ctx = setupTest({
    results: {
      version: 1,
      checks: [],
      docs: 'not-run',
      gitleaksCount: 60,
      gitleaks: [{ file: 'src/a.ts', startLine: 3, ruleId: 'generic-api-key', commit: 'abc123' }],
    },
  });

  await ctx.run();

  expect(ctx.printed.join('')).toContain('::warning::gitleaks found 60 possible secrets');
});

test('it lists how many findings the summary omits on a fork', async () => {
  const ctx = setupTest({
    results: {
      version: 1,
      checks: [],
      docs: 'not-run',
      gitleaksCount: 60,
      gitleaks: [],
    },
  });

  await ctx.run({ FORK: 'true' });

  expect(ctx.summary.join('')).toContain('60 more are in the Scan for secrets step');
});

test('it comments each finding through gh when run as a script', async () => {
  const ctx = setupTest();

  const run = await createScriptRun(join(import.meta.dir, 'post-findings.ts'));

  const gh = await createStubCommand(run.directory, 'gh', [
    { contains: '.head.sha', stdout: 'sha1\n' },
  ]);

  const resultsFile = join(run.directory, 'results.json');

  await writeFile(
    resultsFile,
    JSON.stringify({
      version: 1,
      checks: [],
      docs: 'not-run',
      gitleaksCount: 1,
      gitleaks: [ctx.finding],
    }),
  );

  const result = await run.runScript({
    REPO: 'acme/widgets',
    PR_NUMBER: '7',
    RUN_SHA: 'sha1',
    FORK: 'false',
    RESULTS_FILE: resultsFile,
  });

  const calls = await gh.readCalls();

  expect({
    exitCode: result.exitCode,
    posts: calls.filter((call) => call.includes(' -f body=')),
  }).toStrictEqual({
    exitCode: 0,
    posts: [
      expect.stringContaining(
        `repos/acme/widgets/issues/7/comments -f body=${formatMarker(ctx.finding)}`,
      ),
    ],
  });
});
