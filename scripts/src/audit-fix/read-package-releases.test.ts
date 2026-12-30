import { expect, test } from 'bun:test';
import { HttpResponse, http } from 'msw';
import { network } from '../test-utils/mocks/network.ts';
import { readPackageReleases } from './read-package-releases.ts';

test('it reads the versions of a scoped package and when each was published', async () => {
  network.use(
    http.get('https://registry.npmjs.org/@isaacs%2fnonrecursive-glob-match', () =>
      HttpResponse.json({
        versions: { '1.1.13': {}, '1.2.0': {} },
        time: { created: '2026-01-01T00:00:00.000Z', '1.2.0': '2026-12-28T10:00:00.000Z' },
      }),
    ),
  );

  const releases = await readPackageReleases('@isaacs/nonrecursive-glob-match');

  expect(releases).toStrictEqual({
    versions: ['1.1.13', '1.2.0'],
    publishedAt: { created: '2026-01-01T00:00:00.000Z', '1.2.0': '2026-12-28T10:00:00.000Z' },
  });
});

test('it reads nothing for a package the registry does not have', async () => {
  network.use(
    http.get('https://registry.npmjs.org/left-pad', () => new HttpResponse(null, { status: 404 })),
  );

  const releases = await readPackageReleases('left-pad');

  expect(releases).toBeUndefined();
});
