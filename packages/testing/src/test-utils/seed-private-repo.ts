import type { FakeGitHub } from '../github/types.ts';

// Two private repos of acme. The app's installation 7 reaches only acme/kiln, to read contents,
// with the token ghs_reader. ghp_stranger is a user who is a collaborator of neither.
export function seedPrivateRepo(github: FakeGitHub): void {
  const app = github.apps.seed({});

  github.repos.seed({ fullName: 'acme/kiln', private: true, files: { 'a.txt': 'a' } });
  github.repos.seed({ fullName: 'acme/shed', private: true });

  github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { contents: 'read' },
  });

  github.tokens.seed({ token: 'ghs_reader', installationID: 7 });
  github.tokens.seed({ token: 'ghp_stranger', user: 'sol' });
}
