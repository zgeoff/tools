import { appendFile } from 'node:fs/promises';
import { writeStepOutputs } from '../../../packages/chex/src/output/write-step-outputs.ts';
import { isRecord } from '../../../packages/std/src/guards/is-record.ts';
import type { RunCommand } from '../ci/run-command.ts';
import { runCommand } from '../ci/run-command.ts';

export interface CIPlanStep {
  readonly cwd: string;

  readonly env: Readonly<Record<string, string | undefined>>;

  readonly runCommand: RunCommand;

  readonly appendOutput: (path: string, text: string) => Promise<void>;

  readonly writeOutput: (text: string) => void;
}

// Runs `chex ci-plan --json` and writes the plan as step outputs. Returns the step's exit code.
export async function writeCIPlan(step: Readonly<CIPlanStep>): Promise<number> {
  const chex = step.env['CHEX'] ?? '';
  const outputPath = step.env['GITHUB_OUTPUT'] ?? '';

  if (chex === '' || outputPath === '') {
    step.writeOutput('::error::the plan step needs CHEX and GITHUB_OUTPUT\n');

    return 1;
  }

  const result = await step.runCommand(['bun', 'x', chex, 'ci-plan', '--json'], {
    cwd: step.cwd,
    env: step.env,
  });

  if (result.exitCode !== 0) {
    const errors = result.stdout.split('\n').filter((line) => line.startsWith('::error::'));

    const message =
      errors.length > 0
        ? `${errors.join('\n')}\n`
        : `::error::chex ci-plan exited with ${result.exitCode}: ${result.stderr.trim()}\n`;

    step.writeOutput(message);

    return 1;
  }

  const plan = parseCIPlan(result.stdout);

  if (plan === undefined) {
    step.writeOutput('::error::chex ci-plan --json printed no valid plan\n');

    return 1;
  }

  await writeStepOutputs({ appendText: step.appendOutput }, outputPath, {
    scripts: plan.scripts.join(' '),
    'node-version': plan.nodeVersion ?? '',
    'timeout-minutes': String(plan.timeoutMinutes),
  });

  return 0;
}

interface CIPlan {
  readonly scripts: readonly string[];

  readonly nodeVersion: string | null;

  readonly timeoutMinutes: number;
}

function parseCIPlan(text: string): CIPlan | undefined {
  let parsed: unknown;

  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }

  if (!isRecord(parsed)) {
    return undefined;
  }

  const scripts = parsed['scripts'];
  const nodeVersion = parsed['nodeVersion'];
  const timeoutMinutes = parsed['timeoutMinutes'];

  if (
    !Array.isArray(scripts) ||
    !scripts.every(
      (name: unknown): name is string => typeof name === 'string' && /^\S+$/u.test(name),
    ) ||
    !(nodeVersion === null || typeof nodeVersion === 'string') ||
    typeof timeoutMinutes !== 'number' ||
    !Number.isInteger(timeoutMinutes)
  ) {
    return undefined;
  }

  return { scripts, nodeVersion, timeoutMinutes };
}

if (import.meta.main) {
  process.exitCode = await writeCIPlan({
    cwd: process.cwd(),
    env: process.env,
    runCommand,
    appendOutput: (path, text) => appendFile(path, text),
    writeOutput: (text) => {
      process.stdout.write(text);
    },
  });
}
