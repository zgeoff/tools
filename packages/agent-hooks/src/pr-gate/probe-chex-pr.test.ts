import { expect, test } from 'bun:test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createTempDir } from '@zgeoff/testing/fs';
import { writeChexManifest } from '../test-utils/write-chex-manifest.ts';
import { probeChexPr } from './probe-chex-pr.ts';

function setupTest() {
  const root = createTempDir('probe-chex-pr').path;

  return { root, withPr: JSON.stringify({ exports: { './pr': './src/pr/run-pr-command.ts' } }) };
}

test('it finds the pr export of the chex that the folder installs', async () => {
  const ctx = setupTest();

  await writeChexManifest(ctx.root, ctx.withPr);

  const found = await probeChexPr(ctx.root);

  expect(found).toBe(true);
});

test('it finds the chex that a folder above installs', async () => {
  const ctx = setupTest();
  const deep = join(ctx.root, 'a/b');

  await mkdir(deep, { recursive: true });
  await writeChexManifest(ctx.root, ctx.withPr);

  const found = await probeChexPr(deep);

  expect(found).toBe(true);
});

test('it finds no pr export in a chex that lacks it', async () => {
  const ctx = setupTest();

  await writeChexManifest(ctx.root, JSON.stringify({ exports: { './config': './src/c.ts' } }));

  const found = await probeChexPr(ctx.root);

  expect(found).toBe(false);
});

test('it reads the nearest chex, not one above it', async () => {
  const ctx = setupTest();
  const inner = join(ctx.root, 'packages/app');

  await writeChexManifest(ctx.root, ctx.withPr);
  await writeChexManifest(inner, JSON.stringify({ exports: {} }));

  const found = await probeChexPr(inner);

  expect(found).toBe(false);
});

test('it finds no pr export when the package.json is not JSON', async () => {
  const ctx = setupTest();

  await writeChexManifest(ctx.root, '{ "exports": ');

  const found = await probeChexPr(ctx.root);

  expect(found).toBe(false);
});

test('it finds no pr export when no chex is installed', async () => {
  const ctx = setupTest();

  const found = await probeChexPr(ctx.root);

  expect(found).toBe(false);
});
