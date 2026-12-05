import type { MergedReleasePR } from './types.ts';

export interface ReleaseTagModeInput {
  // The tested commit.
  readonly sha: string;

  // The newest merged release PR that release-please has not tagged, or null.
  readonly newest: MergedReleasePR | null;

  // Whether the tested commit contains the newest PR's merge commit.
  readonly isMergeContained: boolean;
}

export interface ReleaseTagMode {
  readonly skipGitHubRelease: boolean;

  readonly note: string;
}

// release-please may tag only a merge commit that the tested commit contains, so a tag never names
// a commit newer than the one the run tested.
export function pickReleaseTagMode(input: Readonly<ReleaseTagModeInput>): ReleaseTagMode {
  const newest = input.newest;
  const sha = input.sha;

  if (newest === null) {
    return { skipGitHubRelease: true, note: 'no merged release PR waits for a tag' };
  }

  if (newest.mergeCommit === sha) {
    return {
      skipGitHubRelease: false,
      note: `release PR #${String(newest.number)} merged at the tested commit ${sha}; this run tags it`,
    };
  }

  if (input.isMergeContained) {
    return {
      skipGitHubRelease: false,
      note: `release PR #${String(newest.number)} merged at ${newest.mergeCommit}, before the tested commit ${sha}; this run tags ${newest.mergeCommit} and the package holds ${sha}`,
    };
  }

  return {
    skipGitHubRelease: true,
    note: `release PR #${String(newest.number)} merged at ${newest.mergeCommit}, which the tested commit ${sha} does not contain; a later run tags it`,
  };
}
