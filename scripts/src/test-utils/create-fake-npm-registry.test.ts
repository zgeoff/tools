import { expect, test } from 'bun:test';
import { createFakeNpmRegistry } from './create-fake-npm-registry.ts';

test('it answers a seeded scoped package with its dist-tags, versions and publish times', async () => {
  const registry = createFakeNpmRegistry();

  registry.seed('@isaacs/nonrecursive-glob-match', {
    time: { '1.1.13': '2026-12-26T10:00:00.000Z', '1.2.0': '2026-12-28T10:00:00.000Z' },
    deprecated: ['1.1.13'],
    distTags: { latest: '1.2.0' },
  });

  const response = registry.fetch(
    new Request('https://registry.npmjs.org/@isaacs%2fnonrecursive-glob-match'),
  );

  const manifest: unknown = await response.json();

  expect(manifest).toStrictEqual({
    'dist-tags': { latest: '1.2.0' },
    versions: { '1.1.13': { deprecated: 'deprecated' }, '1.2.0': {} },
    time: { '1.1.13': '2026-12-26T10:00:00.000Z', '1.2.0': '2026-12-28T10:00:00.000Z' },
  });
});

test('it answers a package nobody seeded with a 404', () => {
  const registry = createFakeNpmRegistry();
  const response = registry.fetch(new Request('https://registry.npmjs.org/left-pad'));

  expect(response.status).toBe(404);
});
