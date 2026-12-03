import { join } from 'node:path';
import type { FileSystem } from '../ci/file-system.ts';
import { nodeFileSystem } from '../ci/node-file-system.ts';
import { runCheckedCommand } from '../ci/run-checked-command.ts';
import type { RunCommand } from '../ci/run-command.ts';
import { runCommand } from '../ci/run-command.ts';
import { parsePendingLabels } from './parse-pending-labels.ts';
import type { ReleaseTag } from './parse-release-tags.ts';
import { parseReleaseTags } from './parse-release-tags.ts';

export interface VerifyReleaseTagsStep {
  // A clone that holds the history of GITHUB_SHA; the CHECKOUT variable names it when a run starts
  // in another folder.
  readonly cwd: string;

  // GH_TOKEN, a token that deletes releases and edits pull requests, GITHUB_REPOSITORY,
  // RELEASE_OUTPUTS, the JSON of the release-please step's outputs, GITHUB_SHA, and the step's
  // GITHUB_STEP_SUMMARY file.
  readonly env: Readonly<Record<string, string | undefined>>;

  readonly runCommand: RunCommand;

  readonly fileSystem: Pick<FileSystem, 'appendText' | 'probePath' | 'readText'>;

  readonly writeOutput: (text: string) => void;
}

// Deletes the release and tag that name a commit the tested one does not contain, marks the PR
// pending again so the push run of that commit tags it, and fails the step. Returns the exit code.
export async function runVerifyReleaseTags(step: Readonly<VerifyReleaseTagsStep>): Promise<number> {
  const sha = step.env['GITHUB_SHA'] ?? '';
  const repo = step.env['GITHUB_REPOSITORY'] ?? '';
  const tags = parseReleaseTags(step.env['RELEASE_OUTPUTS'] ?? '');

  if (sha === '' || repo === '' || tags === null) {
    step.writeOutput(
      '::error::the tag check needs GITHUB_SHA, GITHUB_REPOSITORY and the RELEASE_OUTPUTS JSON\n',
    );

    return 1;
  }

  const options = { cwd: step.cwd, env: step.env };

  const verdicts = await Promise.all(
    tags.map(async (release) => {
      const ancestry =
        release.commit === sha
          ? null
          : await step.runCommand(
              ['git', 'merge-base', '--is-ancestor', release.commit, sha],
              options,
            );

      return { release, isContained: ancestry === null || ancestry.exitCode === 0 };
    }),
  );

  const untested = verdicts.filter((verdict) => !verdict.isContained);

  for (const verdict of verdicts.filter((candidate) => candidate.isContained)) {
    step.writeOutput(
      `${verdict.release.tag} names ${verdict.release.commit}, which the tested commit ${sha} contains\n`,
    );
  }

  if (untested.length > 0) {
    const configPath = join(
      step.cwd,
      step.env['RELEASE_PLEASE_CONFIG'] ?? 'release-please-config.json',
    );

    const hasConfig = await step.fileSystem.probePath(configPath);

    const configText = hasConfig ? await step.fileSystem.readText(configPath) : null;
    const [pendingLabel = ''] = parsePendingLabels(configText);

    for (const verdict of untested) {
      await takeBackTag({ step, repo, release: verdict.release, pendingLabel });
    }
  }

  const notes = untested.map(
    (verdict) =>
      `${verdict.release.tag} names ${verdict.release.commit}, which the tested commit ${sha} does not contain; this run deleted the tag, and the push run of ${verdict.release.commit} tests it and tags it again`,
  );

  for (const note of notes) {
    step.writeOutput(`::error::${note}\n`);
  }

  const summaryPath = step.env['GITHUB_STEP_SUMMARY'] ?? '';

  if (summaryPath !== '' && notes.length > 0) {
    await step.fileSystem.appendText(summaryPath, notes.map((note) => `${note}\n`).join(''));
  }

  return notes.length === 0 ? 0 : 1;
}

interface TagTakeBack {
  readonly step: Readonly<VerifyReleaseTagsStep>;

  readonly repo: string;

  readonly release: ReleaseTag;

  readonly pendingLabel: string;
}

// release-please marks a PR it tagged with this label, and finds a PR to tag by its pending label.
const taggedLabel = 'autorelease: tagged';

async function takeBackTag(takeBack: Readonly<TagTakeBack>): Promise<void> {
  const step = takeBack.step;
  const repo = takeBack.repo;
  const release = takeBack.release;
  const pendingLabel = takeBack.pendingLabel;
  const options = { cwd: step.cwd, env: step.env };

  await runCheckedCommand(
    step.runCommand,
    ['gh', 'release', 'delete', release.tag, '--repo', repo, '--cleanup-tag', '--yes'],
    options,
  );

  const pulls = await runCheckedCommand(
    step.runCommand,
    ['gh', 'api', `repos/${repo}/commits/${release.commit}/pulls`, '--jq', '.[].number'],
    options,
  );

  for (const number of pulls.stdout.split('\n').filter((line) => line.trim() !== '')) {
    await runCheckedCommand(
      step.runCommand,
      [
        'gh',
        'pr',
        'edit',
        number.trim(),
        '--repo',
        repo,
        '--remove-label',
        taggedLabel,
        '--add-label',
        pendingLabel,
      ],
      options,
    );
  }
}

if (import.meta.main) {
  process.exitCode = await runVerifyReleaseTags({
    cwd: process.env['CHECKOUT'] ?? process.cwd(),
    env: process.env,
    runCommand,
    fileSystem: nodeFileSystem,
    writeOutput: (text) => {
      process.stdout.write(text);
    },
  });
}
