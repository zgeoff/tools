import { expect, mock, test } from 'bun:test';
import { buildStubCheckRunner } from '../test-utils/build-stub-check-runner.ts';
import { runChex } from './run-chex.ts';

function setupTest() {
  const lines: string[] = [];
  const runInit = mock(() => Promise.resolve(0));
  const runCIPlan = mock(() => Promise.resolve(1));
  const runCIPlanJSON = mock(() => Promise.resolve(0));

  const runCIOnly = mock<(check: string, command: readonly string[]) => Promise<number>>(() =>
    Promise.resolve(7),
  );

  const runPr = mock<(args: readonly string[]) => Promise<number>>(() => Promise.resolve(5));

  const writeOutput = (text: string) => {
    lines.push(`out ${text}`);
  };

  const writeError = (text: string) => {
    lines.push(`err ${text}`);
  };

  return { lines, runInit, runCIPlan, runCIPlanJSON, runCIOnly, runPr, writeOutput, writeError };
}

test('it prints cleared with the name of each check that passes', async () => {
  const ctx = setupTest();
  const stub = buildStubCheckRunner({ length: 0, links: 0 });

  const exitCode = await runChex(['length', 'links'], { ...ctx, runCheck: stub.runCheck });

  expect({ exitCode, lines: ctx.lines }).toStrictEqual({
    exitCode: 0,
    lines: ['out cleared: length\n', 'out cleared: links\n'],
  });

  expect(stub.calls).toStrictEqual(['length', 'links']);
});

test('it prints bounced for a failed check, runs the checks after it, and exits 1', async () => {
  const ctx = setupTest();
  const stub = buildStubCheckRunner({ prose: 1, skill: 0 });

  const exitCode = await runChex(['prose', 'skill'], { ...ctx, runCheck: stub.runCheck });

  expect({ exitCode, lines: ctx.lines }).toStrictEqual({
    exitCode: 1,
    lines: ['out bounced: prose\n', 'out cleared: skill\n'],
  });

  expect(stub.calls).toStrictEqual(['prose', 'skill']);
});

test('it prints no verdict line for pr-body tick-chex, whose output is the body', async () => {
  const ctx = setupTest();
  const stub = buildStubCheckRunner({ 'pr-body': 0 });

  const exitCode = await runChex(['pr-body', 'tick-chex', '--body-file', 'body.md', '--passed'], {
    ...ctx,
    runCheck: stub.runCheck,
  });

  expect({ exitCode, lines: ctx.lines }).toStrictEqual({ exitCode: 0, lines: [] });
  expect(stub.calls).toStrictEqual(['pr-body tick-chex --body-file body.md --passed']);
});

test('it exits 2 when a check cannot run, and prints bounced', async () => {
  const ctx = setupTest();
  const stub = buildStubCheckRunner({ commits: 2, 'local-paths': 1 });

  const exitCode = await runChex(['commits', 'local-paths'], { ...ctx, runCheck: stub.runCheck });

  expect({ exitCode, lines: ctx.lines }).toStrictEqual({
    exitCode: 2,
    lines: ['out bounced: commits\n', 'out bounced: local-paths\n'],
  });
});

test('it prints bounced and exits 2 for a check that throws, and runs the checks after it', async () => {
  const ctx = setupTest();

  const stub = buildStubCheckRunner({
    length: new Error('Executable not found in $PATH: "bash"'),
    commits: 0,
  });

  const exitCode = await runChex(['length', 'commits'], { ...ctx, runCheck: stub.runCheck });

  expect({ exitCode, lines: ctx.lines }).toStrictEqual({
    exitCode: 2,
    lines: [
      'err chex: length cannot run: Executable not found in $PATH: "bash"\n',
      'out bounced: length\n',
      'out cleared: commits\n',
    ],
  });

  expect(stub.calls).toStrictEqual(['length', 'commits']);
});

test('it exits 2 and prints bounced for a check that exits with a shell code such as 127', async () => {
  const ctx = setupTest();
  const stub = buildStubCheckRunner({ links: 127 });

  const exitCode = await runChex(['links'], { ...ctx, runCheck: stub.runCheck });

  expect({ exitCode, lines: ctx.lines }).toStrictEqual({
    exitCode: 2,
    lines: ['out bounced: links\n'],
  });
});

test('it hands the arguments to the one check it names', async () => {
  const ctx = setupTest();
  const stub = buildStubCheckRunner({ workflows: 0 });

  const exitCode = await runChex(['workflows', '.github/workflows/pr.yml'], {
    ...ctx,
    runCheck: stub.runCheck,
  });

  expect(exitCode).toBe(0);
  expect(stub.calls).toStrictEqual(['workflows .github/workflows/pr.yml']);
});

test('it runs init for the init command and prints no check line', async () => {
  const ctx = setupTest();
  const stub = buildStubCheckRunner({});

  const exitCode = await runChex(['init'], { ...ctx, runCheck: stub.runCheck });

  expect({ exitCode, lines: ctx.lines }).toStrictEqual({ exitCode: 0, lines: [] });
  expect(stub.calls).toStrictEqual([]);
  expect(ctx.runInit).toHaveBeenCalledTimes(1);
});

test('it exits with the exit code of the CI plan for the ci-plan command, and prints no check line', async () => {
  const ctx = setupTest();
  const stub = buildStubCheckRunner({});

  const exitCode = await runChex(['ci-plan'], { ...ctx, runCheck: stub.runCheck });

  expect({ exitCode, lines: ctx.lines }).toStrictEqual({ exitCode: 1, lines: [] });
  expect(stub.calls).toStrictEqual([]);
  expect(ctx.runInit).not.toHaveBeenCalled();
});

test('it runs the JSON plan, not the step plan, for ci-plan --json', async () => {
  const ctx = setupTest();
  const stub = buildStubCheckRunner({});

  const exitCode = await runChex(['ci-plan', '--json'], { ...ctx, runCheck: stub.runCheck });

  expect({ exitCode, lines: ctx.lines }).toStrictEqual({ exitCode: 0, lines: [] });
  expect(ctx.runCIPlanJSON).toHaveBeenCalledTimes(1);
  expect(ctx.runCIPlan).not.toHaveBeenCalled();
});

test('it exits with the exit code of the ci-only command, and prints no check line', async () => {
  const ctx = setupTest();
  const stub = buildStubCheckRunner({});

  const exitCode = await runChex(['ci-only', 'lint', '--', 'oxlint', 'a.ts'], {
    ...ctx,
    runCheck: stub.runCheck,
  });

  expect({ exitCode, lines: ctx.lines, calls: ctx.runCIOnly.mock.calls }).toStrictEqual({
    exitCode: 7,
    lines: [],
    calls: [['lint', ['oxlint', 'a.ts']]],
  });
});

test('it runs the pr command with its arguments, prints no verdict line and returns its exit code', async () => {
  const ctx = setupTest();
  const stub = buildStubCheckRunner({});

  const exitCode = await runChex(['pr', 'create', '--title', 'feat: add x'], {
    ...ctx,
    runCheck: stub.runCheck,
  });

  expect({ exitCode, lines: ctx.lines, calls: ctx.runPr.mock.calls }).toStrictEqual({
    exitCode: 5,
    lines: [],
    calls: [[['create', '--title', 'feat: add x']]],
  });
});

test('it exits 2 and runs nothing for a pr subcommand that is neither create nor edit', async () => {
  const ctx = setupTest();
  const stub = buildStubCheckRunner({});

  const exitCode = await runChex(['pr', 'merge'], { ...ctx, runCheck: stub.runCheck });

  expect({
    exitCode,
    calls: ctx.runPr.mock.calls,
    refusal: ctx.lines[0]?.startsWith('err chex: pr takes create or edit\n'),
  }).toStrictEqual({ exitCode: 2, calls: [], refusal: true });
});

test('it exits 2 with the usage and runs nothing for an unknown check', async () => {
  const ctx = setupTest();
  const stub = buildStubCheckRunner({});

  const exitCode = await runChex(['spelling'], { ...ctx, runCheck: stub.runCheck });

  expect({ exitCode, lines: ctx.lines }).toStrictEqual({
    exitCode: 2,
    lines: [
      'err chex: unknown check "spelling"\n' +
        'usage: chex <check>... | chex <check> [args...] | chex init | chex ci-plan [--json]\n' +
        '       | chex ci-only <lint|typecheck> -- command...\n' +
        '       | chex pr create|edit [gh pr flags...]\n' +
        'checks: prose, length, links, readmes, skill, commits, local-paths, test-timeouts, lint-overrides, test-layout, name-leaks, shell-scripts, workflows, dependency-gates, uncommitted, typecheck, pr-body\n',
    ],
  });

  expect(stub.calls).toStrictEqual([]);
});
