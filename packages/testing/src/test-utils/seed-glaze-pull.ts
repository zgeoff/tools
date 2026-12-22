import type { FakeGitHub, PullRecord } from '../github/types.ts';

// Pull request 1 of a seeded acme/kiln: the branch glaze adds glaze.ts, with the label wet.
export function seedGlazePull(github: FakeGitHub): PullRecord {
  return github.pulls.seed({
    repo: 'acme/kiln',
    head: 'glaze',
    files: { 'glaze.ts': 'blue\n' },
    title: 'Glaze',
    labels: ['wet'],
  });
}
