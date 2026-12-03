import { expect, test } from 'bun:test';
import { createStubToolsCheckout } from './create-stub-tools-checkout.ts';

test('it holds the registry at the tip of main, with the older commit in the history', async () => {
  const checkout = await createStubToolsCheckout({ 'example/kettle': { central: true } });

  const registry = Bun.spawnSync(['git', 'show', 'origin/main:sync/repos.json'], {
    cwd: checkout.path,
  }).stdout.toString();

  const result = Bun.spawnSync(
    ['git', 'merge-base', '--is-ancestor', checkout.olderCommit, 'HEAD'],
    {
      cwd: checkout.path,
    },
  );

  expect(JSON.parse(registry)).toStrictEqual({ 'example/kettle': { central: true } });
  expect(result.exitCode).toBe(0);
});

test('it keeps the newer commit out of the checked-out files', async () => {
  const checkout = await createStubToolsCheckout({});

  const result = Bun.spawnSync(['git', 'cat-file', '-e', `${checkout.newerCommit}:NEWER.md`], {
    cwd: checkout.path,
  });

  const head = Bun.spawnSync(['git', 'rev-parse', 'HEAD'], { cwd: checkout.path });

  expect(result.exitCode).toBe(0);
  expect(head.stdout.toString().trim()).toBe(checkout.commit);
});

test('it lists the files a synced repo holds, with the guard pinned to the synced commit', async () => {
  const checkout = await createStubToolsCheckout({});

  expect(checkout.desiredFiles['.github/workflows/guard.yml']).toBe(
    checkout.readGuardText(checkout.commit),
  );
});
