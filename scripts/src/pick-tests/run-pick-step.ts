import { writeStepOutputs } from '../../../packages/chex/src/output/write-step-outputs.ts';
import type { FileSystem } from '../ci/file-system.ts';
import type { RunCommand } from '../ci/run-command.ts';
import { formatLogText } from './format-log-text.ts';
import { parseSlowTests } from './parse-slow-tests.ts';
import { pickSlowTestRuns } from './pick-slow-test-runs.ts';
import { readPushFacts } from './read-push-facts.ts';
import type { PushFacts } from './types.ts';

export interface PickStep {
  readonly env: Readonly<Record<string, string | undefined>>;

  readonly fileSystem: Pick<FileSystem, 'appendText'>;

  readonly runCommand: RunCommand;

  readonly writeOutput: (text: string) => void;
}

const requiredNames = ['EVENT', 'SHA', 'REPO', 'CHECKOUT', 'CHEX', 'GITHUB_OUTPUT'] as const;

// The step reads EVENT, SHA, ONLY, REPO, CHECKOUT, CHEX, EXTRA_RUN_ALL and GITHUB_OUTPUT from its
// env, prints a line for each slow test, and writes the runs output. Returns the step's exit code.
export async function runPickStep(step: Readonly<PickStep>): Promise<number> {
  const missing = requiredNames.filter((name) => (step.env[name] ?? '') === '');

  if (missing.length > 0) {
    step.writeOutput(`::error::the pick step needs ${missing.join(', ')}\n`);

    return 1;
  }

  const event = step.env['EVENT'] ?? '';
  const checkout = step.env['CHECKOUT'] ?? '';

  const plan = await step.runCommand(['bun', 'x', step.env['CHEX'] ?? '', 'ci-plan', '--json'], {
    cwd: checkout,
    env: step.env,
  });

  // chex reports a bad settings entry as an annotation on stdout, so a failed run passes it on.
  if (plan.exitCode !== 0) {
    step.writeOutput(plan.stdout);

    step.writeOutput(
      `::error::chex ci-plan exited with ${plan.exitCode}: ${formatLogText(plan.stderr.trim())}\n`,
    );

    return 1;
  }

  // A downloaded step script imports no package, so ts-pattern's match is out of reach here.
  const parsed = parseSlowTests(plan.stdout);

  if (parsed.kind === 'refused') {
    step.writeOutput(`::error::${formatLogText(parsed.reason)}\n`);

    return 1;
  }

  const push: PushFacts =
    event === 'push'
      ? await readPushFacts({
          repo: step.env['REPO'] ?? '',
          sha: step.env['SHA'] ?? '',
          checkout,
          env: step.env,
          runCommand: step.runCommand,
          slowTests: parsed.slowTests,
          imagePins: parsed.imagePins,
          extraRunAll: splitWords(step.env['EXTRA_RUN_ALL']),
        })
      : { kind: 'run-all', reason: 'not a push' };

  const pick = pickSlowTestRuns({
    event,
    only: splitWords(step.env['ONLY']),
    slowTests: parsed.slowTests,
    push,
  });

  if (pick.kind === 'refused') {
    step.writeOutput(`::error::${formatLogText(pick.message)}\n`);

    return 1;
  }

  for (const row of pick.rows) {
    step.writeOutput(`${formatLogText(`${row.name}: ${row.run} (${row.why})`)}\n`);
  }

  const runs = Object.fromEntries(pick.rows.map((row) => [row.name, row.run]));

  await writeStepOutputs(step.fileSystem, step.env['GITHUB_OUTPUT'] ?? '', {
    runs: JSON.stringify(runs),
  });

  return 0;
}

function splitWords(text: string | undefined): string[] {
  return (text ?? '').split(/\s+/u).filter((word) => word !== '');
}
