import type { AppRecord, FakeGitHub } from '../github/types.ts';

export interface InstalledRepo {
  readonly app: AppRecord;

  // The sha of the repo's main branch.
  readonly head: string;
}

// acme/kiln with one commit, and an app named potter installed on it as installation 7, whose
// token ghs_potter may write contents, pull requests and checks, and read statuses.
export function seedInstalledRepo(github: FakeGitHub): InstalledRepo {
  const app = github.apps.seed({ slug: 'potter' });

  github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { contents: 'write', pull_requests: 'write', checks: 'write', statuses: 'read' },
  });

  github.tokens.seed({ token: 'ghs_potter', installationID: 7 });

  const head = github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';

  return { app, head };
}
