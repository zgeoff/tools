import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStubBin, runBashScript } from '@zgeoff/testing/bin';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { buildMockHeadResponse } from './test-utils/build-mock-head-response.ts';
import { createStubGH } from './test-utils/create-stub-gh.ts';

async function setupTest() {
  // Inside the checkout, not the system temp dir: the folder is git-ignored.
  const directory = await mkdtemp(
    join(import.meta.dir, readRunFolderPrefix('.test-merge-release-prs-')),
  );

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const gh = await createStubGH(directory);

  const scriptPath = fileURLToPath(new URL('merge-release-prs.sh', import.meta.url));
  const outputPath = join(directory, 'output');

  await writeFile(outputPath, '');

  const runScript = (args: readonly string[], env: Readonly<Record<string, string>> = {}) =>
    runBashScript({
      script: scriptPath,
      args,
      stubDirectory: directory,
      tempDirectory: directory,
      commands: [
        'awk',
        'bash',
        'cat',
        'date',
        'dirname',
        'grep',
        'jq',
        'sed',
        'seq',
        'sleep',
        'tr',
        'wc',
      ],

      // Polls without a pause; no test's outcome reads it.
      env: { POLL_INTERVAL: '0', GITHUB_OUTPUT: outputPath, ...env },
    });

  const readOutput = () => readFile(outputPath, 'utf8');

  return {
    stubDirectory: directory,
    writeResponses: gh.writeResponses,
    runScript,
    readCalls: gh.readCalls,
    readOutput,
  };
}

test('it waits for checks that have not started yet, then merges the checked head', async () => {
  const ctx = await setupTest();

  await ctx.writeResponses('prs', [[{ number: 145 }]]);

  await ctx.writeResponses('heads', [
    buildMockHeadResponse('abc123', []),
    buildMockHeadResponse('abc123', []),
    buildMockHeadResponse('abc123', [
      { name: 'pr / checks', status: 'IN_PROGRESS', conclusion: null },
    ]),
    buildMockHeadResponse('abc123', [
      { name: 'pr / checks', status: 'COMPLETED', conclusion: 'SUCCESS' },
    ]),
  ]);

  const result = await ctx.runScript(['zgeoff/tools']);
  const calls = await ctx.readCalls();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'merged release PR #145 at abc123\n',
    stderr: '',
  });

  expect(
    calls.filter(
      (call) =>
        call ===
        'api graphql -f owner=zgeoff -f name=tools -f ref=refs/heads/release-please--branches--main',
    ),
  ).toHaveLength(4);

  expect(calls.at(-1)).toBe(`pr merge 145 --repo zgeoff/tools --squash --match-head-commit abc123`);

  const output = await ctx.readOutput();

  expect(output).toBe('merged=true\n');
});

test('it waits on the head a push moved the branch to, and merges that head', async () => {
  const ctx = await setupTest();

  await ctx.writeResponses('prs', [[{ number: 145 }]]);

  await ctx.writeResponses('heads', [
    buildMockHeadResponse('old111', [
      { name: 'pr / checks', status: 'IN_PROGRESS', conclusion: null },
    ]),
    buildMockHeadResponse('new222', []),
    buildMockHeadResponse('new222', [
      { name: 'pr / checks', status: 'COMPLETED', conclusion: 'SUCCESS' },
    ]),
  ]);

  const result = await ctx.runScript(['zgeoff/tools']);
  const calls = await ctx.readCalls();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'merged release PR #145 at new222\n',
    stderr: '',
  });

  expect(
    calls.filter(
      (call) =>
        call ===
        'api graphql -f owner=zgeoff -f name=tools -f ref=refs/heads/release-please--branches--main',
    ),
  ).toHaveLength(3);

  expect(calls.at(-1)).toBe(`pr merge 145 --repo zgeoff/tools --squash --match-head-commit new222`);
});

test('it waits for the GitHub Actions checks when other apps pass first', async () => {
  const ctx = await setupTest();

  await ctx.writeResponses('prs', [[{ number: 145 }]]);

  const socket = {
    name: 'Socket Security: Project Report',
    status: 'COMPLETED',
    conclusion: 'SUCCESS',
    app: 'socket-security',
  };

  const coderabbit = { context: 'CodeRabbit', state: 'SUCCESS' };

  await ctx.writeResponses('heads', [
    buildMockHeadResponse('abc123', [], [coderabbit]),
    buildMockHeadResponse('abc123', [socket], [coderabbit]),
    buildMockHeadResponse(
      'abc123',
      [socket, { name: 'pr / checks', status: 'IN_PROGRESS', conclusion: null }],
      [coderabbit],
    ),
    buildMockHeadResponse(
      'abc123',
      [socket, { name: 'pr / checks', status: 'COMPLETED', conclusion: 'SUCCESS' }],
      [coderabbit],
    ),
  ]);

  const result = await ctx.runScript(['zgeoff/tools']);
  const calls = await ctx.readCalls();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'merged release PR #145 at abc123\n',
    stderr: '',
  });

  expect(
    calls.filter(
      (call) =>
        call ===
        'api graphql -f owner=zgeoff -f name=tools -f ref=refs/heads/release-please--branches--main',
    ),
  ).toHaveLength(4);

  expect(calls.at(-1)).toBe(`pr merge 145 --repo zgeoff/tools --squash --match-head-commit abc123`);
});

test('it counts skipped checks and passed commit statuses as passed', async () => {
  const ctx = await setupTest();

  await ctx.writeResponses('prs', [[{ number: 145 }]]);

  await ctx.writeResponses('heads', [
    buildMockHeadResponse(
      'abc123',
      [
        { name: 'pr / checks', status: 'COMPLETED', conclusion: 'SUCCESS' },
        { name: 'pr / gitleaks', status: 'COMPLETED', conclusion: 'SKIPPED' },
      ],
      [{ context: 'CodeRabbit', state: 'SUCCESS' }],
    ),
  ]);

  const result = await ctx.runScript(['zgeoff/tools']);
  const calls = await ctx.readCalls();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'merged release PR #145 at abc123\n',
    stderr: '',
  });

  expect(calls.at(-1)).toBe(`pr merge 145 --repo zgeoff/tools --squash --match-head-commit abc123`);
});

test.each(['FAILURE', 'CANCELLED', 'TIMED_OUT', 'ACTION_REQUIRED', 'STARTUP_FAILURE'])(
  'it leaves the release PR open with a warning when a check ends with %s',
  async (conclusion) => {
    const ctx = await setupTest();

    await ctx.writeResponses('prs', [[{ number: 145 }]]);

    await ctx.writeResponses('heads', [
      buildMockHeadResponse('abc123', [
        { name: 'pr / checks', status: 'COMPLETED', conclusion },
        { name: 'pr / gitleaks', status: 'COMPLETED', conclusion: 'SUCCESS' },
      ]),
    ]);

    const result = await ctx.runScript(['zgeoff/tools']);
    const calls = await ctx.readCalls();

    expect({
      exitCode: result.exitCode,
      stdout: result.stdout,
      stderr: result.stderr,
    }).toStrictEqual({
      exitCode: 0,
      stdout:
        '::warning::release PR #145: failing checks on abc123: pr / checks; leaving it open for the next push run\n',
      stderr: '',
    });

    expect(calls.filter((call) => call.startsWith('pr merge'))).toBeEmpty();
  },
);

test('it merges when a later run of a check passed after an earlier run was cancelled', async () => {
  const ctx = await setupTest();

  await ctx.writeResponses('prs', [[{ number: 145 }]]);

  await ctx.writeResponses('heads', [
    buildMockHeadResponse('abc123', [
      { name: 'verify / gate', status: 'COMPLETED', conclusion: 'SUCCESS', suite: 8 },
      { name: 'verify / gate', status: 'COMPLETED', conclusion: 'CANCELLED', suite: 7 },
    ]),
  ]);

  const result = await ctx.runScript(['zgeoff/tools']);

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'merged release PR #145 at abc123\n',
    stderr: '',
  });
});

test('it leaves the release PR open when the latest run of a check was cancelled', async () => {
  const ctx = await setupTest();

  await ctx.writeResponses('prs', [[{ number: 145 }]]);

  await ctx.writeResponses('heads', [
    buildMockHeadResponse('abc123', [
      { name: 'verify / gate', status: 'COMPLETED', conclusion: 'SUCCESS', suite: 7 },
      { name: 'verify / gate', status: 'COMPLETED', conclusion: 'CANCELLED', suite: 8 },
    ]),
  ]);

  const result = await ctx.runScript(['zgeoff/tools']);

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout:
      '::warning::release PR #145: failing checks on abc123: verify / gate; leaving it open for the next push run\n',
    stderr: '',
  });
});

test('it leaves the release PR open when an earlier run of a check failed and a later run passed', async () => {
  const ctx = await setupTest();

  await ctx.writeResponses('prs', [[{ number: 145 }]]);

  await ctx.writeResponses('heads', [
    buildMockHeadResponse('abc123', [
      { name: 'verify / gate', status: 'COMPLETED', conclusion: 'FAILURE', suite: 7 },
      { name: 'verify / gate', status: 'COMPLETED', conclusion: 'SUCCESS', suite: 8 },
    ]),
  ]);

  const result = await ctx.runScript(['zgeoff/tools']);

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout:
      '::warning::release PR #145: failing checks on abc123: verify / gate; leaving it open for the next push run\n',
    stderr: '',
  });
});

test('it leaves the release PR open when one run holds a cancelled and a passed check of one name', async () => {
  const ctx = await setupTest();

  await ctx.writeResponses('prs', [[{ number: 145 }]]);

  await ctx.writeResponses('heads', [
    buildMockHeadResponse('abc123', [
      { name: 'verify / gate', status: 'COMPLETED', conclusion: 'CANCELLED', suite: 7 },
      { name: 'verify / gate', status: 'COMPLETED', conclusion: 'SUCCESS', suite: 7 },
    ]),
  ]);

  const result = await ctx.runScript(['zgeoff/tools']);

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout:
      '::warning::release PR #145: failing checks on abc123: verify / gate; leaving it open for the next push run\n',
    stderr: '',
  });
});

test('it waits for a later run of a check that has not finished, then merges past the cancelled one', async () => {
  const ctx = await setupTest();

  await ctx.writeResponses('prs', [[{ number: 145 }]]);

  await ctx.writeResponses('heads', [
    buildMockHeadResponse('abc123', [
      { name: 'verify / gate', status: 'COMPLETED', conclusion: 'CANCELLED', suite: 7 },
      { name: 'verify / gate', status: 'QUEUED', conclusion: null, suite: 8 },
    ]),
    buildMockHeadResponse('abc123', [
      { name: 'verify / gate', status: 'COMPLETED', conclusion: 'CANCELLED', suite: 7 },
      { name: 'verify / gate', status: 'COMPLETED', conclusion: 'SUCCESS', suite: 8 },
    ]),
  ]);

  const result = await ctx.runScript(['zgeoff/tools']);

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'merged release PR #145 at abc123\n',
    stderr: '',
  });
});

test('it leaves the release PR open with a warning when a commit status fails', async () => {
  const ctx = await setupTest();

  await ctx.writeResponses('prs', [[{ number: 145 }]]);

  await ctx.writeResponses('heads', [
    buildMockHeadResponse(
      'abc123',
      [{ name: 'pr / checks', status: 'COMPLETED', conclusion: 'SUCCESS' }],
      [{ context: 'ci/legacy', state: 'ERROR' }],
    ),
  ]);

  const result = await ctx.runScript(['zgeoff/tools']);
  const calls = await ctx.readCalls();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout:
      '::warning::release PR #145: failing checks on abc123: ci/legacy; leaving it open for the next push run\n',
    stderr: '',
  });

  expect(calls.filter((call) => call.startsWith('pr merge'))).toBeEmpty();

  const output = await ctx.readOutput();

  expect(output).toBe('');
});

test('it turns on auto-merge and exits cleanly when only required checks outlast the wait', async () => {
  const ctx = await setupTest();

  await ctx.writeResponses('prs', [[{ number: 145 }]]);
  await ctx.writeResponses('mergeable', [{ baseRefName: 'main' }]);

  await ctx.writeResponses('rules', [
    [
      { type: 'pull_request' },
      {
        type: 'required_status_checks',
        parameters: { required_status_checks: [{ context: 'pr / checks' }] },
      },
    ],
  ]);

  await ctx.writeResponses('heads', [
    buildMockHeadResponse('abc123', [
      { name: 'pr / checks', status: 'IN_PROGRESS', conclusion: null },
    ]),
  ]);

  const result = await ctx.runScript(['zgeoff/tools'], { CHECKS_TIMEOUT_MINUTES: '0' });
  const calls = await ctx.readCalls();
  const output = await ctx.readOutput();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'release PR #145 checks on abc123 did not finish within 0s; turning on auto-merge\n',
    stderr: '',
  });

  expect(output).toBe('');

  expect(calls.filter((call) => call.startsWith('pr merge'))).toStrictEqual([
    'pr merge 145 --repo zgeoff/tools --auto --squash --match-head-commit abc123',
  ]);
});

test('it leaves the release PR open without auto-merge when no ruleset requires a check', async () => {
  const ctx = await setupTest();

  await ctx.writeResponses('prs', [[{ number: 145 }]]);
  await ctx.writeResponses('mergeable', [{ baseRefName: 'main' }]);
  await ctx.writeResponses('rules', [[{ type: 'pull_request' }]]);

  await ctx.writeResponses('heads', [
    buildMockHeadResponse('abc123', [
      { name: 'pr / checks', status: 'IN_PROGRESS', conclusion: null },
    ]),
  ]);

  const result = await ctx.runScript(['zgeoff/tools'], { CHECKS_TIMEOUT_MINUTES: '0' });
  const calls = await ctx.readCalls();
  const output = await ctx.readOutput();

  expect({ exitCode: result.exitCode, stdout: result.stdout }).toStrictEqual({
    exitCode: 0,
    stdout:
      'release PR #145 checks on abc123 did not finish within 0s; a ruleset on main does not require every pending check, so the next push to main merges it\n',
  });

  expect(output).toBe('');
  expect(calls.filter((call) => call.startsWith('pr merge'))).toBeEmpty();
});

test('it leaves the release PR open without auto-merge while a check the ruleset does not require runs', async () => {
  const ctx = await setupTest();

  await ctx.writeResponses('prs', [[{ number: 145 }]]);
  await ctx.writeResponses('mergeable', [{ baseRefName: 'main' }]);

  await ctx.writeResponses('rules', [
    [
      {
        type: 'required_status_checks',
        parameters: { required_status_checks: [{ context: 'pr / checks' }] },
      },
    ],
  ]);

  await ctx.writeResponses('heads', [
    buildMockHeadResponse('abc123', [
      { name: 'pr / checks', status: 'COMPLETED', conclusion: 'SUCCESS' },
      { name: 'pr / e2e', status: 'IN_PROGRESS', conclusion: null },
    ]),
  ]);

  const result = await ctx.runScript(['zgeoff/tools'], { CHECKS_TIMEOUT_MINUTES: '0' });
  const calls = await ctx.readCalls();

  expect({ exitCode: result.exitCode, stdout: result.stdout }).toStrictEqual({
    exitCode: 0,
    stdout:
      'release PR #145 checks on abc123 did not finish within 0s; a ruleset on main does not require every pending check, so the next push to main merges it\n',
  });

  expect(calls.filter((call) => call.startsWith('pr merge'))).toBeEmpty();
});

test('it exits cleanly with the PR open when auto-merge does not turn on', async () => {
  const ctx = await setupTest();

  await ctx.writeResponses('prs', [[{ number: 145 }]]);
  await ctx.writeResponses('mergeable', [{ baseRefName: 'main' }]);
  await ctx.writeResponses('merges', ['error']);

  await ctx.writeResponses('rules', [
    [
      {
        type: 'required_status_checks',
        parameters: { required_status_checks: [{ context: 'pr / checks' }] },
      },
    ],
  ]);

  await ctx.writeResponses('heads', [
    buildMockHeadResponse('abc123', [
      { name: 'pr / checks', status: 'IN_PROGRESS', conclusion: null },
    ]),
  ]);

  const result = await ctx.runScript(['zgeoff/tools'], { CHECKS_TIMEOUT_MINUTES: '0' });

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'release PR #145 checks on abc123 did not finish within 0s; turning on auto-merge\n',
    stderr:
      'HTTP 502\nrelease PR #145: auto-merge did not turn on; the next push to main merges it\n',
  });

  const output = await ctx.readOutput();

  expect(output).toBe('');
});

test('it leaves the release PR open with a warning when it has conflicts', async () => {
  const ctx = await setupTest();

  await ctx.writeResponses('prs', [[{ number: 145 }]]);

  await ctx.writeResponses('heads', [
    buildMockHeadResponse('abc123', [
      { name: 'pr / checks', status: 'COMPLETED', conclusion: 'SUCCESS' },
    ]),
  ]);

  await ctx.writeResponses('mergeable', [{ mergeable: 'CONFLICTING' }]);

  const result = await ctx.runScript(['zgeoff/tools']);

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout:
      '::warning::release PR #145: GitHub reports it has conflicts; leaving it open for the next push run\n',
    stderr: '',
  });

  const calls = await ctx.readCalls();

  expect(calls.filter((call) => call.startsWith('pr merge'))).toBeEmpty();

  const output = await ctx.readOutput();

  expect(output).toBe('');
});

test('it leaves the release PR open with a warning when GitHub reports it blocked', async () => {
  const ctx = await setupTest();

  await ctx.writeResponses('prs', [[{ number: 849 }]]);

  await ctx.writeResponses('heads', [
    buildMockHeadResponse('abc123', [
      { name: 'pr / checks', status: 'COMPLETED', conclusion: 'SUCCESS' },
    ]),
  ]);

  await ctx.writeResponses('mergeable', [
    { mergeable: 'MERGEABLE', mergeStateStatus: 'BLOCKED', state: 'OPEN' },
  ]);

  await ctx.writeResponses('merges', [
    'error: Pull request zgeoff/tools#849 is not mergeable: the base branch policy prohibits the merge.',
  ]);

  const result = await ctx.runScript(['zgeoff/tools']);
  const calls = await ctx.readCalls();

  expect({ exitCode: result.exitCode, stdout: result.stdout }).toStrictEqual({
    exitCode: 0,
    stdout:
      '::warning::release PR #849: GitHub reports it not mergeable (blocked): Pull request zgeoff/tools#849 is not mergeable: the base branch policy prohibits the merge.; leaving it open for the next push run\n',
  });

  expect(calls.filter((call) => call.startsWith('pr merge')).length).toBeGreaterThan(0);

  const output = await ctx.readOutput();

  expect(output).toBe('');
});

test('it leaves the release PR open with a warning when another push moves its head', async () => {
  const ctx = await setupTest();

  await ctx.writeResponses('prs', [[{ number: 145 }]]);

  await ctx.writeResponses('heads', [
    buildMockHeadResponse('abc123', [
      { name: 'pr / checks', status: 'COMPLETED', conclusion: 'SUCCESS' },
    ]),
  ]);

  await ctx.writeResponses('merges', [
    'error: Head branch was modified. Review and try the merge again.',
  ]);

  const result = await ctx.runScript(['zgeoff/tools']);

  expect({ exitCode: result.exitCode, stdout: result.stdout }).toStrictEqual({
    exitCode: 0,
    stdout:
      '::warning::release PR #145: the release branch moved during the merge: Head branch was modified. Review and try the merge again.; leaving it open for the next push run\n',
  });
});

test('it fails the step when an API error follows a not-mergeable reply', async () => {
  const ctx = await setupTest();

  await ctx.writeResponses('prs', [[{ number: 145 }]]);

  await ctx.writeResponses('heads', [
    buildMockHeadResponse('abc123', [
      { name: 'pr / checks', status: 'COMPLETED', conclusion: 'SUCCESS' },
    ]),
  ]);

  await ctx.writeResponses('merges', ['error: Pull request is not mergeable: blocked.', 'error']);

  const result = await ctx.runScript(['zgeoff/tools']);

  expect({ exitCode: result.exitCode, stdout: result.stdout }).toStrictEqual({
    exitCode: 1,
    stdout: '',
  });
});

test('it fails the step when the merge call fails for a reason other than mergeability', async () => {
  const ctx = await setupTest();

  await ctx.writeResponses('prs', [[{ number: 145 }]]);

  await ctx.writeResponses('heads', [
    buildMockHeadResponse('abc123', [
      { name: 'pr / checks', status: 'COMPLETED', conclusion: 'SUCCESS' },
    ]),
  ]);

  await ctx.writeResponses('merges', ['error']);

  const result = await ctx.runScript(['zgeoff/tools']);

  expect({ exitCode: result.exitCode, stdout: result.stdout }).toStrictEqual({
    exitCode: 1,
    stdout: '',
  });

  expect(result.stderr).toContain('release PR #145: the merge failed');

  const output = await ctx.readOutput();

  expect(output).toBe('');
});

test('it exits cleanly when the release PR merges while its own merge call fails', async () => {
  const ctx = await setupTest();

  await ctx.writeResponses('prs', [[{ number: 145 }]]);

  await ctx.writeResponses('heads', [
    buildMockHeadResponse('abc123', [
      { name: 'pr / checks', status: 'COMPLETED', conclusion: 'SUCCESS' },
    ]),
  ]);

  await ctx.writeResponses('mergeable', [
    { mergeable: 'MERGEABLE', state: 'OPEN' },
    { mergeable: 'UNKNOWN', state: 'MERGED' },
  ]);

  await ctx.writeResponses('merges', ['error']);

  const result = await ctx.runScript(['zgeoff/tools']);
  const calls = await ctx.readCalls();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'release PR #145 is already merged; the run of its merge commit tags it\n',
    stderr: 'HTTP 502\n',
  });

  expect(calls.filter((call) => call.startsWith('pr merge'))).toHaveLength(1);

  const output = await ctx.readOutput();

  expect(output).toBe('');
});

test.each([
  {
    state: 'MERGED',
    stdout: 'release PR #145 is already merged; the run of its merge commit tags it\n',
  },
  { state: 'CLOSED', stdout: 'release PR #145 was closed during the wait\n' },
])('it exits cleanly when the release branch is deleted under a $state release PR', async (row) => {
  const ctx = await setupTest();

  await ctx.writeResponses('prs', [[{ number: 145 }]]);

  await ctx.writeResponses('heads', [
    buildMockHeadResponse('abc123', [
      { name: 'pr / checks', status: 'IN_PROGRESS', conclusion: null },
    ]),
    { data: { repository: { ref: null } } },
  ]);

  await ctx.writeResponses('mergeable', [{ state: row.state }]);

  const result = await ctx.runScript(['zgeoff/tools']);
  const calls = await ctx.readCalls();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({ exitCode: 0, stdout: row.stdout, stderr: '' });

  expect(calls.filter((call) => call.startsWith('pr merge'))).toBeEmpty();

  const output = await ctx.readOutput();

  expect(output).toBe('');
});

test('it fails the step when the release branch is gone under an open release PR', async () => {
  const ctx = await setupTest();

  await ctx.writeResponses('prs', [[{ number: 145 }]]);
  await ctx.writeResponses('heads', [{ data: { repository: { ref: null } } }]);
  await ctx.writeResponses('mergeable', [{ state: 'OPEN' }]);

  const result = await ctx.runScript(['zgeoff/tools']);

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 1,
    stdout: '',
    stderr: 'release PR #145: its branch release-please--branches--main is gone\n',
  });
});

test("it fails the step when the read of the release PR's state fails after its branch is gone", async () => {
  const ctx = await setupTest();

  await ctx.writeResponses('prs', [[{ number: 145 }]]);
  await ctx.writeResponses('heads', [{ data: { repository: { ref: null } } }]);
  await ctx.writeResponses('mergeable', ['error']);

  const result = await ctx.runScript(['zgeoff/tools']);

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({ exitCode: 1, stdout: '', stderr: 'HTTP 502\n' });
});

test('it exits cleanly when no release PR is open', async () => {
  const ctx = await setupTest();
  const result = await ctx.runScript(['zgeoff/tools']);
  const calls = await ctx.readCalls();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'no open release PR\n',
    stderr: '',
  });

  expect(calls).toStrictEqual([
    'pr list --repo zgeoff/tools --head release-please--branches--main --json number,baseRefName',
  ]);

  const output = await ctx.readOutput();

  expect(output).toBe('');
});

test('it merges the release PR of the branch it is given', async () => {
  const ctx = await setupTest();

  await ctx.writeResponses('prs', [[{ number: 212 }]]);

  await ctx.writeResponses('heads', [
    buildMockHeadResponse('cafe12', [
      { name: 'pr / checks', status: 'COMPLETED', conclusion: 'SUCCESS' },
    ]),
  ]);

  const result = await ctx.runScript([
    'zgeoff/tools',
    'release-please--branches--main--components--@acme/kettle',
  ]);

  const calls = await ctx.readCalls();

  expect({ exitCode: result.exitCode, stdout: result.stdout }).toStrictEqual({
    exitCode: 0,
    stdout: 'merged release PR #212 at cafe12\n',
  });

  expect(calls.filter((call) => !call.startsWith('pr view'))).toStrictEqual([
    'pr list --repo zgeoff/tools --head release-please--branches--main--components--@acme/kettle --json number,baseRefName',
    'api graphql -f owner=zgeoff -f name=tools -f ref=refs/heads/release-please--branches--main--components--@acme/kettle',
    'api --paginate repos/zgeoff/tools/rules/branches/main',
    'pr merge 212 --repo zgeoff/tools --squash --match-head-commit cafe12',
  ]);
});

test('it refuses more than two arguments', async () => {
  const ctx = await setupTest();
  const result = await ctx.runScript(['zgeoff/tools', 'release-please--branches--main', 'extra']);

  expect({ exitCode: result.exitCode, stderr: result.stderr }).toStrictEqual({
    exitCode: 2,
    stderr: 'usage: merge-release-prs.sh <owner/repo> [<release branch>]\n',
  });
});

test("it waits exactly the caller's minutes, in seconds, before it leaves the release PR open", async () => {
  const ctx = await setupTest();

  // The wait starts at 1000. Two minutes as 120 seconds polls again at 1119
  // and stops at 1120; any other conversion polls once or more than twice.
  createStubBin(ctx.stubDirectory, 'date', {
    answers: [1000, 1119, 1120, 1121].map((time) => ({ args: ['+%s'], stdout: `${time}\n` })),
  });

  await ctx.writeResponses('prs', [[{ number: 212 }]]);
  await ctx.writeResponses('mergeable', [{ baseRefName: 'main' }]);

  await ctx.writeResponses('heads', [
    buildMockHeadResponse('cafe12', [
      { name: 'pr / checks', status: 'IN_PROGRESS', conclusion: null },
    ]),
  ]);

  const result = await ctx.runScript(['zgeoff/tools'], { CHECKS_TIMEOUT_MINUTES: '2' });
  const calls = await ctx.readCalls();
  const output = await ctx.readOutput();

  expect(result.exitCode).toBe(0);
  expect(calls.filter((call) => call.startsWith('api graphql'))).toHaveLength(2);
  expect(calls.filter((call) => call.startsWith('pr merge'))).toBeEmpty();
  expect(output).toBe('');
});

test('it waits for a required check that GitHub has not created yet, then merges', async () => {
  const ctx = await setupTest();

  await ctx.writeResponses('prs', [[{ number: 145, baseRefName: 'main' }]]);

  await ctx.writeResponses('rules', [
    [
      {
        type: 'required_status_checks',
        parameters: { required_status_checks: [{ context: 'pr / checks' }] },
      },
    ],
  ]);

  // A reusable workflow's checks appear only once the called workflow starts, so the head first
  // shows passed checks with the required one absent.
  await ctx.writeResponses('heads', [
    buildMockHeadResponse('abc123', [
      { name: 'renovate-config', status: 'COMPLETED', conclusion: 'SUCCESS' },
    ]),
    buildMockHeadResponse('abc123', [
      { name: 'renovate-config', status: 'COMPLETED', conclusion: 'SUCCESS' },
      { name: 'pr / checks', status: 'COMPLETED', conclusion: 'SUCCESS' },
    ]),
  ]);

  const result = await ctx.runScript(['zgeoff/tools']);
  const calls = await ctx.readCalls();

  expect({ exitCode: result.exitCode, stdout: result.stdout }).toStrictEqual({
    exitCode: 0,
    stdout: 'merged release PR #145 at abc123\n',
  });

  expect(
    calls.filter(
      (call) =>
        call ===
        'api graphql -f owner=zgeoff -f name=tools -f ref=refs/heads/release-please--branches--main',
    ),
  ).toHaveLength(2);
});
