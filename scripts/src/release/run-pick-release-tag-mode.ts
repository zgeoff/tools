import { writeStepOutputs } from '../../../packages/chex/src/output/write-step-outputs.ts';
import type { FileSystem } from '../ci/file-system.ts';
import { nodeFileSystem } from '../ci/node-file-system.ts';
import { runCheckedCommand } from '../ci/run-checked-command.ts';
import type { RunCommand } from '../ci/run-command.ts';
import { runCommand } from '../ci/run-command.ts';
import { parseMergedReleasePRs } from './parse-merged-release-prs.ts';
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

  readonly fileSystem: Pick<FileSystem, 'appendText'>;

  readonly writeOutput: (text: string) => void;
}

// Decides whether the release-please call of this run may tag, and writes skip-github-release to
// the step's outputs. It looks for merged PRs with release-please's default pending label,
// autorelease: pending. Returns the step's exit code.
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
      'autorelease: pending',
      '--json',
      'number,mergeCommit,mergedAt',
    ],
    options,
  );

  const newest = pickNewestReleasePR(parseMergedReleasePRs(result.stdout));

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
