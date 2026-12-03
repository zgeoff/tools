import type { FileSystem } from '../ci/file-system.ts';
import { nodeFileSystem } from '../ci/node-file-system.ts';
import type { RunCommand } from '../ci/run-command.ts';
import { runCommand } from '../ci/run-command.ts';
import { parseReleaseTags } from './parse-release-tags.ts';

export interface VerifyReleaseTagsStep {
  // A clone that holds the history of GITHUB_SHA.
  readonly cwd: string;

  // RELEASE_OUTPUTS, the JSON of the release-please step's outputs, GITHUB_SHA, and the step's
  // GITHUB_STEP_SUMMARY file.
  readonly env: Readonly<Record<string, string | undefined>>;

  readonly runCommand: RunCommand;

  readonly fileSystem: Pick<FileSystem, 'appendText'>;

  readonly writeOutput: (text: string) => void;
}

// Fails for a tag that names a commit the tested one does not contain, which a release PR that
// merged after the tag decision can still get. The failure stops this run's publish, and the push
// run of that commit publishes it. Returns the step's exit code.
export async function runVerifyReleaseTags(step: Readonly<VerifyReleaseTagsStep>): Promise<number> {
  const sha = step.env['GITHUB_SHA'] ?? '';
  const tags = parseReleaseTags(step.env['RELEASE_OUTPUTS'] ?? '');

  if (sha === '' || tags === null) {
    step.writeOutput('::error::the tag check needs GITHUB_SHA and the RELEASE_OUTPUTS JSON\n');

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

  const notes = untested.map(
    (verdict) =>
      `${verdict.release.tag} names ${verdict.release.commit}, which the tested commit ${sha} does not contain; the push run of ${verdict.release.commit} tests it and publishes it`,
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

if (import.meta.main) {
  process.exitCode = await runVerifyReleaseTags({
    cwd: process.cwd(),
    env: process.env,
    runCommand,
    fileSystem: nodeFileSystem,
    writeOutput: (text) => {
      process.stdout.write(text);
    },
  });
}
