import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { recordWarnedSkills } from './record-warned-skills.ts';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), 'warned-skills-'));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  return { directory };
}

test('it returns only the skills that no earlier call recorded', async () => {
  const ctx = await setupTest();

  await recordWarnedSkills(ctx.directory, ['testing', '../escape']);

  const recorded = await recordWarnedSkills(ctx.directory, [
    'testing',
    '../escape',
    'docs-writing',
  ]);

  expect(recorded).toStrictEqual(['docs-writing']);
});

test('it returns every skill each time when the session has no state folder', async () => {
  await recordWarnedSkills(null, ['testing']);

  const recorded = await recordWarnedSkills(null, ['testing']);

  expect(recorded).toStrictEqual(['testing']);
});

test('it returns every skill each time when a file sits at the state folder', async () => {
  const ctx = await setupTest();

  const stateDir = join(ctx.directory, 'state');

  await writeFile(stateDir, '');
  await recordWarnedSkills(stateDir, ['testing']);

  const recorded = await recordWarnedSkills(stateDir, ['testing']);

  expect(recorded).toStrictEqual(['testing']);
});
