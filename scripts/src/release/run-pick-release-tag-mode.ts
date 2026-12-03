import { join } from 'node:path';
import { writeStepOutputs } from '../../../packages/chex/src/output/write-step-outputs.ts';
import type { FileSystem } from '../ci/file-system.ts';
import { nodeFileSystem } from '../ci/node-file-system.ts';
import { runCheckedCommand } from '../ci/run-checked-command.ts';
import type { RunCommand } from '../ci/run-command.ts';
import { runCommand } from '../ci/run-command.ts';
import { parseMergedReleasePRs } from './parse-merged-release-prs.ts';
import { parsePendingLabels } from './parse-pending-labels.ts';
import { pickNewestReleasePR } from './pick-newest-release-pr.ts';
import { pickReleaseTagMode } from './pick-release-tag-mode.ts';

export interface ReleaseTagModeStep {
  // A clone that holds the history of GITHUB_SHA; the CHECKOUT variable names it when a run starts
  // in another folder.
  readonly cwd: string;

  // GH_TOKEN, a token that reads pull requests, GITHUB_REPOSITORY, GITHUB_SHA, and the step's
  // GITHUB_OUTPUT and GITHUB_STEP_SUMMARY files.
  readonly env: Readonly<Record<string, string | undefined>>;

  readonly runCommand: RunCommand;

  readonly fileSystem: Pick<FileSystem, 'appendText' | 'probePath' | 'readText'>;

  readonly writeOutput: (text: string) => void;
}

// Decides whether the release-please call of this run may tag, and writes skip-github-release to
// the step's outputs. It looks for merged PRs with each label that the clone's release-please
// config sets, the default one when it sets none. Returns the step's exit code.
export async function runPickReleaseTagMode(step: Readonly<ReleaseTagModeStep>): Promise<number> {
  const repo = step.env['GITHUB_REPOSITORY'] ?? '';
  const sha = step.env['GITHUB_SHA'] ?? '';
  const outputPath = step.env['GITHUB_OUTPUT'] ?? '';

  if (repo === '' || sha === '' || outputPath === '') {
    step.writeOutput(
      '::error::the tag decision needs GITHUB_REPOSITORY, GITHUB_SHA and GITHUB_OUTPUT\n',
    );

    return 1;
  }

  const options = { cwd: step.cwd, env: step.env };

  const configPath = join(
    step.cwd,
    step.env['RELEASE_PLEASE_CONFIG'] ?? 'release-please-config.json',
  );

  const hasConfig = await step.fileSystem.probePath(configPath);

  const configText = hasConfig ? await step.fileSystem.readText(configPath) : null;

  const lists = await Promise.all(
    parsePendingLabels(configText).map(async (label) => {
      const result = await runCheckedCommand(
        step.runCommand,
        [
          'gh',
          'pr',
          'list',
          '--repo',
          repo,
          '--state',
          'merged',
          '--label',
          label,
          '--json',
          'number,mergeCommit,mergedAt',
        ],
        options,
      );

      return parseMergedReleasePRs(result.stdout);
    }),
  );

  const newest = pickNewestReleasePR(lists.flat());

  const ancestry =
    newest === null
      ? null
      : await step.runCommand(
          ['git', 'merge-base', '--is-ancestor', newest.mergeCommit, sha],
          options,
        );

  const mode = pickReleaseTagMode({ sha, newest, isMergeContained: ancestry?.exitCode === 0 });

  step.writeOutput(`${mode.note}\n`);

  await writeStepOutputs(step.fileSystem, outputPath, {
    'skip-github-release': String(mode.skipGitHubRelease),
  });

  const summaryPath = step.env['GITHUB_STEP_SUMMARY'] ?? '';

  if (summaryPath !== '') {
    await step.fileSystem.appendText(summaryPath, `${mode.note}\n`);
  }

  return 0;
}

if (import.meta.main) {
  process.exitCode = await runPickReleaseTagMode({
    cwd: process.env['CHECKOUT'] ?? process.cwd(),
    env: process.env,
    runCommand,
    fileSystem: nodeFileSystem,
    writeOutput: (text) => {
      process.stdout.write(text);
    },
  });
}
