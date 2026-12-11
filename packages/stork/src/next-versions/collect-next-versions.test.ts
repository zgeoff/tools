import { expect, test } from 'bun:test';
import { collectNextVersions } from './collect-next-versions.ts';

test('it gives each package of a component with a pending release the release version and the run number', () => {
  const next = collectNextVersions({
    componentPaths: ['.'],
    mainVersions: { '.': '8.25.0' },
    branchVersions: { '.': '9.0.0' },
    packages: [
      { folder: 'packages/client', manifest: { name: '@kite/client', version: '8.25.0' } },
    ],
    runNumber: 1234,
  });

  expect(next).toStrictEqual([
    {
      folder: 'packages/client',
      name: '@kite/client',
      version: '9.0.0-next.1234',
      manifest: {
        name: '@kite/client',
        version: '9.0.0-next.1234',
        publishConfig: { tag: 'next' },
      },
    },
  ]);
});

test.each([
  { case: 'the release branch holds the same version', branchVersions: { '.': '8.25.0' } },
  { case: 'the release branch holds a lower version', branchVersions: { '.': '8.24.0' } },
  { case: 'the release branch has no manifest', branchVersions: undefined },
  { case: 'the release branch lacks the component', branchVersions: { other: '9.0.0' } },
  { case: 'the release branch holds a prerelease', branchVersions: { '.': '9.0.0-rc.1' } },
])('it gives no next version when $case', (row) => {
  const next = collectNextVersions({
    componentPaths: ['.'],
    mainVersions: { '.': '8.25.0' },
    branchVersions: row.branchVersions,
    packages: [
      { folder: 'packages/client', manifest: { name: '@kite/client', version: '8.25.0' } },
    ],
    runNumber: 7,
  });

  expect(next).toStrictEqual([]);
});

test('it skips a private package', () => {
  const next = collectNextVersions({
    componentPaths: ['.'],
    mainVersions: { '.': '1.0.0' },
    branchVersions: { '.': '1.1.0' },
    packages: [{ folder: 'packages/e2e', manifest: { name: '@kite/e2e', private: true } }],
    runNumber: 7,
  });

  expect(next).toStrictEqual([]);
});

test('it sets the next dist-tag in publishConfig and drops a top-level tag', () => {
  const next = collectNextVersions({
    componentPaths: ['.'],
    mainVersions: { '.': '1.0.0' },
    branchVersions: { '.': '2.0.0' },
    packages: [
      {
        folder: 'packages/api',
        manifest: {
          name: '@kite/api',
          version: '1.0.0',
          tag: 'latest',
          publishConfig: { access: 'public', tag: 'latest' },
        },
      },
    ],
    runNumber: 7,
  });

  expect(next).toStrictEqual([
    {
      folder: 'packages/api',
      name: '@kite/api',
      version: '2.0.0-next.7',
      manifest: {
        name: '@kite/api',
        version: '2.0.0-next.7',
        publishConfig: { access: 'public', tag: 'next' },
      },
    },
  ]);
});

test('it pins a workspace dependency on a sibling with a next version to that version', () => {
  const next = collectNextVersions({
    componentPaths: ['.'],
    mainVersions: { '.': '1.0.0' },
    branchVersions: { '.': '2.0.0' },
    packages: [
      { folder: 'packages/api', manifest: { name: '@kite/api', version: '1.0.0' } },
      {
        folder: 'packages/client',
        manifest: {
          name: '@kite/client',
          version: '1.0.0',
          dependencies: { '@kite/api': 'workspace:*', api: 'workspace:@kite/api@*', zod: '4.1.0' },
          peerDependencies: { '@kite/api': 'workspace:^' },
          devDependencies: { '@kite/api': 'workspace:*' },
        },
      },
    ],
    runNumber: 7,
  });

  expect(next).toStrictEqual([
    {
      folder: 'packages/api',
      name: '@kite/api',
      version: '2.0.0-next.7',
      manifest: { name: '@kite/api', version: '2.0.0-next.7', publishConfig: { tag: 'next' } },
    },
    {
      folder: 'packages/client',
      name: '@kite/client',
      version: '2.0.0-next.7',
      manifest: {
        name: '@kite/client',
        version: '2.0.0-next.7',
        publishConfig: { tag: 'next' },
        dependencies: {
          '@kite/api': '2.0.0-next.7',
          api: 'npm:@kite/api@2.0.0-next.7',
          zod: '4.1.0',
        },
        peerDependencies: { '@kite/api': '2.0.0-next.7' },
        devDependencies: { '@kite/api': 'workspace:*' },
      },
    },
  ]);
});

test('it takes the version of the nearest component and leaves a sibling with no pending release alone', () => {
  const next = collectNextVersions({
    componentPaths: ['.', 'packages/gateway'],
    mainVersions: { '.': '9.3.0', 'packages/gateway': '7.14.0' },
    branchVersions: { '.': '9.3.0', 'packages/gateway': '7.15.0' },
    packages: [
      { folder: 'packages/contract', manifest: { name: '@kite/contract', version: '9.3.0' } },
      {
        folder: 'packages/gateway',
        manifest: {
          name: '@kite/gateway',
          version: '7.14.0',
          dependencies: { '@kite/contract': 'workspace:*' },
        },
      },
    ],
    runNumber: 7,
  });

  expect(next).toStrictEqual([
    {
      folder: 'packages/gateway',
      name: '@kite/gateway',
      version: '7.15.0-next.7',
      manifest: {
        name: '@kite/gateway',
        version: '7.15.0-next.7',
        publishConfig: { tag: 'next' },
        dependencies: { '@kite/contract': 'workspace:*' },
      },
    },
  ]);
});
