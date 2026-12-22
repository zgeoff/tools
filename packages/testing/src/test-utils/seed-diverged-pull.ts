import type { FakeGitHub, PullRecord } from '../github/types.ts';
import { seedInstalledRepo } from './seed-installed-repo.ts';

export interface DivergedPull {
  readonly pull: PullRecord;

  // The sha of main, one commit past where the pull request started.
  readonly base: string;
}

// seedInstalledRepo, a pull request that adds glaze.ts, and a later commit on main that adds
// fire.ts.
export function seedDivergedPull(github: FakeGitHub): DivergedPull {
  seedInstalledRepo(github);

  const pull = github.pulls.seed({
    repo: 'acme/kiln',
    head: 'glaze',
    files: { 'glaze.ts': 'blue\n' },
  });

  github.branches.update({ repo: 'acme/kiln', name: 'main' }, { files: { 'fire.ts': 'hot\n' } });

  const base = github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';

  return { pull, base };
}
