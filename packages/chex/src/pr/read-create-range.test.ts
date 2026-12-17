import { expect, test } from 'bun:test';
import type { RunProgram } from '../program/run-program.ts';
import { parsePrFlags } from './parse-pr-flags.ts';
import { readCreateRange } from './read-create-range.ts';

interface HeadFetch {
  readonly exitCode: number;
  readonly stderr: string;
}

function setupTest(headFetch: HeadFetch) {
  const runProgram: RunProgram = (argv) => {
    const [, command, ...rest] = argv;
    const fetchesHead = command === 'fetch' && rest.at(-1)?.includes('feat-x') === true;

    if (fetchesHead) {
      return { stdout: '', ...headFetch };
    }

    if (command === 'rev-parse' && rest.at(-1) === 'refs/heads/feat-x') {
      return { exitCode: 0, stdout: 'local-tip\n', stderr: '' };
    }

    return {
      exitCode: command === 'rev-parse' || command === 'config' ? 1 : 0,
      stdout: '',
      stderr: '',
    };
  };

  return { runProgram };
}

test('it throws when the head fetch fails for a reason other than a missing branch', () => {
  const ctx = setupTest({ exitCode: 128, stderr: 'fatal: network failed' });

  expect(() =>
    readCreateRange({
      cwd: '/work',
      env: {},
      runProgram: ctx.runProgram,
      flags: parsePrFlags('create', ['--head', 'feat-x', '--base', 'main']),
    }),
  ).toThrow('git fetch failed: fatal: network failed');
});

test('it checks the local branch when origin has no such branch', () => {
  const ctx = setupTest({
    exitCode: 128,
    stderr: "fatal: couldn't find remote ref refs/heads/feat-x",
  });

  expect(
    readCreateRange({
      cwd: '/work',
      env: {},
      runProgram: ctx.runProgram,
      flags: parsePrFlags('create', ['--head', 'feat-x', '--base', 'main']),
    }),
  ).toStrictEqual({ base: 'origin/main', head: 'local-tip', notices: [] });
});
