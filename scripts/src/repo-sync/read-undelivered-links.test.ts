import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { readRunFolderPrefix, writeTreeFiles } from '@zgeoff/testing/fs';
import { nodeFileSystem } from '../ci/node-file-system.ts';
import { readUndeliveredLinks } from './read-undelivered-links.ts';

async function setupTest() {
  const directory = await mkdtemp(
    join(import.meta.dir, readRunFolderPrefix('.test-read-undelivered-links-')),
  );

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  return {
    directory,
    readLinks: () =>
      readUndeliveredLinks(nodeFileSystem, {
        manifest: join(directory, 'tools/sync/manifest.json'),
        toolsRoot: join(directory, 'tools'),
      }),
  };
}

test('it reads the Markdown sources of zgeoff/tools and returns their undelivered links', async () => {
  const ctx = await setupTest();

  await writeTreeFiles(ctx.directory, {
    'tools/docs/kettle.md': 'Descale as [descaling](./guides/descaling.md) says.\n',
    'tools/docs/descaling.md': '# Descaling\n',
    'tools/sync/manifest.json': JSON.stringify([
      {
        name: 'doc-kettle',
        description: 'The kettle doc',
        files: [{ source: 'docs/kettle.md', target: '.claude/kettle.md' }],
      },
      {
        name: 'doc-descaling',
        description: 'The descaling doc',
        optIn: true,
        files: [{ source: 'docs/descaling.md', target: '.claude/guides/descaling.md' }],
      },
    ]),
  });

  const read = await ctx.readLinks();

  expect(read).toStrictEqual({
    kind: 'read',
    links: [
      {
        entry: 'doc-kettle',
        source: 'docs/kettle.md',
        link: './guides/descaling.md',
        owners: ['doc-descaling'],
      },
    ],
  });
});

test('it skips a Markdown source of zgeoff/skills when this checkout holds a file at its path', async () => {
  const ctx = await setupTest();

  await writeTreeFiles(ctx.directory, {
    'tools/skills/teapot/SKILL.md': 'Descale as [descaling](../../guides/descaling.md) says.\n',
    'tools/docs/descaling.md': '# Descaling\n',
    'tools/sync/manifest.json': JSON.stringify([
      {
        name: 'doc-descaling',
        description: 'The descaling doc',
        optIn: true,
        files: [{ source: 'docs/descaling.md', target: '.claude/guides/descaling.md' }],
      },
      {
        name: 'skill-teapot',
        description: 'The teapot skill',
        files: [
          {
            repo: 'zgeoff/skills',
            source: 'skills/teapot/SKILL.md',
            target: '.claude/skills/teapot/SKILL.md',
          },
        ],
      },
    ]),
  });

  const read = await ctx.readLinks();

  expect(read).toStrictEqual({ kind: 'read', links: [] });
});

test('it returns unparsed for a manifest whose entry has no description', async () => {
  const ctx = await setupTest();

  await writeTreeFiles(ctx.directory, {
    'tools/sync/manifest.json': JSON.stringify([{ name: 'doc-kettle', files: [] }]),
  });

  const read = await ctx.readLinks();

  expect(read).toStrictEqual({ kind: 'unparsed' });
});
