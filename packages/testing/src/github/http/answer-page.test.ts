import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it clamps per_page to the page size limit, and links the other pages', async () => {
  const github = createFakeGitHub({ maxPageSize: 2 });

  network.use(...github.handlers);
  github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  for (let index = 1; index < 5; index++) {
    github.branches.seed({ repo: 'acme/kiln', name: `glaze-${index}` });
  }

  const response = await fetch(
    'https://api.github.com/repos/acme/kiln/git/matching-refs/heads/?per_page=50&page=2',
  );

  const body = await response.json();

  expect(body).toHaveLength(2);

  expect(response.headers.get('link')).toBe(
    [
      `<https://api.github.com/repos/acme/kiln/git/matching-refs/heads/?per_page=50&page=1>; rel="prev"`,
      `<https://api.github.com/repos/acme/kiln/git/matching-refs/heads/?per_page=50&page=3>; rel="next"`,
      `<https://api.github.com/repos/acme/kiln/git/matching-refs/heads/?per_page=50&page=3>; rel="last"`,
      `<https://api.github.com/repos/acme/kiln/git/matching-refs/heads/?per_page=50&page=1>; rel="first"`,
    ].join(', '),
  );
});

test('it gives 30 by default, and no Link header for a single page', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  for (let index = 1; index < 3; index++) {
    ctx.github.branches.seed({ repo: 'acme/kiln', name: `glaze-${index}` });
  }

  const response = await fetch('https://api.github.com/repos/acme/kiln/git/matching-refs/heads/');
  const body = await response.json();

  expect(body).toHaveLength(3);
  expect(response.headers.get('link')).toBeNull();
});
