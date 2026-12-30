import { expect, test } from 'bun:test';
import {
  createFakeNpmRegistry,
  fakeNpmRegistryURL,
} from '../test-utils/create-fake-npm-registry.ts';
import { network } from '../test-utils/mocks/network.ts';
import { makePackageReleasesReader } from './make-package-releases-reader.ts';

function setupTest() {
  const registry = createFakeNpmRegistry();

  network.use(...registry.handlers);

  return { registry, read: makePackageReleasesReader(fetch, fakeNpmRegistryURL) };
}

test('it reads the versions, deprecated versions, dist-tags and publish times of a scoped package', async () => {
  const ctx = setupTest();

  ctx.registry.seed('@isaacs/nonrecursive-glob-match', {
    time: { '1.1.13': '2026-12-26T10:00:00.000Z', '1.2.0': '2026-12-28T10:00:00.000Z' },
    deprecated: ['1.1.13'],
    distTags: { latest: '1.2.0' },
  });

  const read = await ctx.read('@isaacs/nonrecursive-glob-match');

  expect(read).toStrictEqual({
    status: 'found',
    releases: {
      versions: ['1.1.13', '1.2.0'],
      deprecated: ['1.1.13'],
      distTags: { latest: '1.2.0' },
      publishedAt: { '1.1.13': '2026-12-26T10:00:00.000Z', '1.2.0': '2026-12-28T10:00:00.000Z' },
    },
  });
});

test('it reads the HTTP status for a package the registry does not have', async () => {
  const ctx = setupTest();

  const read = await ctx.read('left-pad');

  expect(read).toStrictEqual({ status: 'failed', httpStatus: 404 });
});
