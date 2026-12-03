import { join } from 'node:path';
import { makeLoggedCommandRunner } from '../ci/make-logged-command-runner.ts';
import type { RunCommand } from '../ci/run-command.ts';

export interface GitleaksScan {
  readonly cwd: string;

  readonly env: Readonly<Record<string, string | undefined>>;

  readonly runLoggedCommand: RunCommand;

  readonly writeOutput: (text: string) => void;
}

const commitPattern = /^[0-9a-f]{40}$/u;

// Scans the pull request's commits, writes the findings, redacted, to a report in RUNNER_TEMP, and
// returns gitleaks' exit code.
export async function runGitleaksScan(scan: Readonly<GitleaksScan>): Promise<number> {
  const baseSha = scan.env['BASE_SHA'] ?? '';
  const headSha = scan.env['HEAD_SHA'] ?? '';
  const runnerTemp = scan.env['RUNNER_TEMP'] ?? '';

  if (!commitPattern.test(baseSha) || !commitPattern.test(headSha) || runnerTemp === '') {
    scan.writeOutput(
      '::error::the scan needs BASE_SHA and HEAD_SHA, full commit hashes, and RUNNER_TEMP\n',
    );

    return 2;
  }

  const result = await scan.runLoggedCommand(
    [
      'gitleaks',
      'git',
      `--log-opts=${baseSha}..${headSha}`,
      '--redact',
      '--report-format',
      'json',
      '--report-path',
      join(runnerTemp, 'gitleaks.json'),
      '--exit-code',
      '1',
    ],
    { cwd: scan.cwd, env: scan.env },
  );

  return result.exitCode;
}

if (import.meta.main) {
  process.exitCode = await runGitleaksScan({
    cwd: process.cwd(),
    env: process.env,
    runLoggedCommand: makeLoggedCommandRunner({ stdout: process.stdout, stderr: process.stderr }),
    writeOutput: (text) => {
      process.stdout.write(text);
    },
  });
}
