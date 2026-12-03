import { expect, test } from 'bun:test';
import { generateKeyPairSync } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { runCommand } from '../ci/run-command.ts';
import type { StubGitHubOptions } from '../test-utils/create-stub-github.ts';
import { createStubGitHub } from '../test-utils/create-stub-github.ts';
import { createStubToolsCheckout } from '../test-utils/create-stub-tools-checkout.ts';
import { readMainRegistry } from './central/read-main-registry.ts';
import { runCentralSync } from './run-central-sync.ts';

async function setupTest(registry: Record<string, unknown>, options: StubGitHubOptions = {}) {
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const publicKey = pair.publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const privateKey = pair.privateKey.export({ type: 'pkcs1', format: 'pem' }).toString();
  const github = createStubGitHub({ clientID: 'Iv1.tea', slug: 'tea-sync', publicKey }, options);

  const checkout = await createStubToolsCheckout(registry);

  const output: string[] = [];
  const summary: string[] = [];

  const readBytes = async (path: string) => {
    const bytes = await readFile(join(checkout.path, path));

    return new Uint8Array(bytes);
  };

  const run = (env: Record<string, string>, skillsCwd: string | null = null) =>
    runCentralSync({
      cwd: checkout.path,
      skillsCwd,
      env: {
        SYNC_SHA: checkout.commit,
        REPO_SYNC_APP_CLIENT_ID: 'Iv1.tea',
        REPO_SYNC_APP_PRIVATE_KEY: privateKey,
        GITHUB_STEP_SUMMARY: 'summary.md',
        PATH: process.env['PATH'],
        HOME: process.env['HOME'],
        ...env,
      },
      fetch,
      runCommand,
      readText: (path) => readFile(join(checkout.path, path), 'utf8'),
      readRegistry: () =>
        readMainRegistry(runCommand, checkout.path, {
          PATH: process.env['PATH'],
          HOME: process.env['HOME'],
        }),
      readBytes,
      appendText: (_path, text) => {
        summary.push(text);

        return Promise.resolve();
      },
      readNowSeconds: () => 1_000_000,
      writeOutput: (text) => {
        output.push(text);
      },
    });

  return { github, checkout, run, output, summary };
}

test('it opens a pull request with one commit per entry for a central repo that is behind', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', { files: { 'README.md': 'kettle\n' } });

  const code = await ctx.run({});

  expect(code).toBe(0);

  expect(ctx.github.readFiles('example/kettle', 'heads/repo-sync/zgeoff-tools')).toStrictEqual({
    'README.md': 'kettle\n',
    ...ctx.checkout.desiredFiles,
  });

  expect(ctx.github.readPulls('example/kettle')[0]?.autoMergeHead).toBe(
    ctx.github.readBranchHead('example/kettle', 'repo-sync/zgeoff-tools'),
  );
});

test('it commits each manifest entry on its own, in manifest order', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', { files: { 'README.md': 'kettle\n' } });

  await ctx.run({});

  expect(ctx.github.readMessages('example/kettle', 'repo-sync/zgeoff-tools')).toStrictEqual([
    expect.stringContaining('editorconfig'),
    expect.stringContaining('socket'),
    expect.stringContaining('guard'),
    expect.stringContaining('note'),
  ]);
});

test('it opens a pull request that names the synced commit and turns on auto-merge', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', { files: { 'README.md': 'kettle\n' } });

  await ctx.run({});

  const pulls = ctx.github.readPulls('example/kettle');

  expect(pulls).toStrictEqual([
    expect.objectContaining({
      state: 'open',
      head: 'repo-sync/zgeoff-tools',
      autoMergeHead: ctx.github.readBranchHead('example/kettle', 'repo-sync/zgeoff-tools'),
    }),
  ]);

  expect(pulls[0]?.body).toContain(ctx.checkout.commit);
});

test('it makes no write call for a repo that already holds every file', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', { files: ctx.checkout.desiredFiles });

  const code = await ctx.run({});

  expect([code, ctx.github.readWrites()]).toStrictEqual([0, []]);
  expect(ctx.summary.join('')).toContain('current');
});

test('it leaves a pull request that already holds the desired files alone', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', { files: { 'README.md': 'kettle\n' } });

  await ctx.run({});

  const before = ctx.github.readBranchHead('example/kettle', 'repo-sync/zgeoff-tools');
  const writesBefore = ctx.github.readWrites().length;

  const code = await ctx.run({});

  expect([
    code,
    ctx.github.readBranchHead('example/kettle', 'repo-sync/zgeoff-tools'),
  ]).toStrictEqual([0, before]);

  expect(ctx.github.readWrites()).toHaveLength(writesBefore);
  expect(ctx.summary.join('')).toContain('pending');
});

test('it holds a branch that a person pushed to, and writes nothing', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', { files: { 'README.md': 'kettle\n' } });

  await ctx.run({});

  ctx.github.pushByHand('example/kettle', {
    branch: 'repo-sync/zgeoff-tools',
    files: { 'NOTES.md': 'mine\n' },
  });

  const head = ctx.github.readBranchHead('example/kettle', 'repo-sync/zgeoff-tools');
  const writesBefore = ctx.github.readWrites().length;

  const code = await ctx.run({});

  expect([
    code,
    ctx.github.readBranchHead('example/kettle', 'repo-sync/zgeoff-tools'),
  ]).toStrictEqual([0, head]);

  expect(ctx.github.readWrites()).toHaveLength(writesBefore);
  expect(ctx.summary.join('')).toContain('held');
});

test('it fails a repo whose branch holds a person commit with no pull request open', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', { files: { 'README.md': 'kettle\n' } });

  ctx.github.pushByHand('example/kettle', {
    branch: 'repo-sync/zgeoff-tools',
    files: { 'NOTES.md': 'mine\n' },
  });

  const code = await ctx.run({});

  expect([code, ctx.github.readWrites()]).toStrictEqual([1, []]);
});

test('it rebuilds the branch of an open pull request when the synced commit changes the files', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', { files: { 'README.md': 'kettle\n' } });

  await ctx.run({ SYNC_SHA: ctx.checkout.olderCommit });

  const stale = ctx.github.readBranchHead('example/kettle', 'repo-sync/zgeoff-tools');

  await ctx.run({});

  expect(ctx.github.readBranchHead('example/kettle', 'repo-sync/zgeoff-tools')).not.toBe(stale);

  expect(ctx.github.readFiles('example/kettle', 'heads/repo-sync/zgeoff-tools')).toStrictEqual({
    'README.md': 'kettle\n',
    ...ctx.checkout.desiredFiles,
  });

  expect(ctx.github.readPulls('example/kettle')).toHaveLength(1);
});

test('it closes the pull request and removes the branch once main holds every file', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', { files: { 'README.md': 'kettle\n' } });

  await ctx.run({});

  ctx.github.mergeBranch('example/kettle', 'repo-sync/zgeoff-tools');

  await ctx.run({});

  expect(ctx.github.readPulls('example/kettle').map((pull) => pull.state)).toStrictEqual([
    'closed',
  ]);

  expect(ctx.github.probeBranch('example/kettle', 'repo-sync/zgeoff-tools')).toBe(false);
});

test('it skips a repo that is not central, and calls no repo API for it', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: false, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', { files: {} });

  const code = await ctx.run({});

  expect([code, ctx.github.readWrites()]).toStrictEqual([0, []]);

  expect(ctx.github.requests.filter((request) => request.path.startsWith('/repos'))).toStrictEqual(
    [],
  );

  expect(ctx.summary.join('')).toContain('not-central');
});

test('it skips a central repo that the REPOS subset leaves out', async () => {
  const ctx = await setupTest({
    'example/kettle': { central: true, include: [], skip: [] },
    'example/other': { central: true, include: [], skip: [] },
  });

  ctx.github.addRepo('example/kettle', { files: {} });
  ctx.github.addRepo('example/other', { files: {} });

  await ctx.run({ REPOS: 'example/other' });

  expect(ctx.github.probeBranch('example/kettle', 'repo-sync/zgeoff-tools')).toBe(false);
  expect(ctx.github.probeBranch('example/other', 'repo-sync/zgeoff-tools')).toBe(true);
});

test('it syncs the other repos and exits 1 when one repo fails', async () => {
  const ctx = await setupTest({
    'example/a-missing': { central: true, include: [], skip: [] },
    'example/kettle': { central: true, include: [], skip: [] },
  });

  ctx.github.addRepo('example/kettle', { files: {} });

  const code = await ctx.run({});

  expect([code, ctx.github.probeBranch('example/kettle', 'repo-sync/zgeoff-tools')]).toStrictEqual([
    1,
    true,
  ]);

  expect(ctx.output.join('')).toContain('example/a-missing');
});

test('it writes a delivered file at the real path when a parent folder is a symlink', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', {
    files: { '.claude/skills': { symlink: '../agents/skills' } },
  });

  await ctx.run({});

  const files = ctx.github.readFiles('example/kettle', 'heads/repo-sync/zgeoff-tools');

  expect(files['agents/skills/note/SKILL.md']).toBe('A note\n');

  expect(
    ctx.github.readMode('example/kettle', 'heads/repo-sync/zgeoff-tools', '.claude/skills'),
  ).toBe('120000');
});

test('it deletes the old repo-sync stub in its own commit', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  const stub = 'jobs:\n  sync:\n    uses: zgeoff/tools/.github/workflows/repo-sync.yml@main\n';

  ctx.github.addRepo('example/kettle', { files: { '.github/workflows/repo-sync.yml': stub } });

  await ctx.run({});

  expect(
    Object.keys(ctx.github.readFiles('example/kettle', 'heads/repo-sync/zgeoff-tools')),
  ).not.toContain('.github/workflows/repo-sync.yml');

  expect(ctx.github.readMessages('example/kettle', 'repo-sync/zgeoff-tools')).toContainEqual(
    expect.stringContaining('remove the old repo-sync workflow'),
  );
});

test('it warns of an installed repo the registry lacks on the daily run only', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', { files: ctx.checkout.desiredFiles });
  ctx.github.addRepo('example/stray', { files: {} });

  await ctx.run({ EVENT: 'schedule' });

  expect(ctx.output.join('')).toContain('example/stray');
});

test('it does not list installed repos on a run that is not the daily one', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', { files: ctx.checkout.desiredFiles });
  ctx.github.addRepo('example/stray', { files: {} });

  await ctx.run({ EVENT: 'workflow_dispatch' });

  expect(ctx.output.join('')).not.toContain('example/stray');
});

test('it makes no write for a repo that holds every file when its recursive tree comes back truncated', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', {
    files: { 'docs/a.md': 'a\n', ...ctx.checkout.desiredFiles },
    truncatesTrees: true,
  });

  const code = await ctx.run({});

  expect([code, ctx.github.readWrites()]).toStrictEqual([0, []]);
});

test('it fails a repo and writes nothing when a folder of its truncated tree is truncated too', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', {
    files: { 'docs/a.md': 'a\n' },
    truncatesTrees: true,
    truncatesFolders: true,
  });

  const code = await ctx.run({});

  expect([code, ctx.github.readWrites()]).toStrictEqual([1, []]);
  expect(ctx.summary.join('')).toContain('is truncated');
});

test('it holds a pull request when a person pushes to the branch between the read and the write', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', { files: { 'README.md': 'kettle\n' } });

  await ctx.run({ SYNC_SHA: ctx.checkout.olderCommit });

  let hasPushed = false;

  ctx.github.onRequest((request) => {
    if (request.path === '/graphql' && !hasPushed) {
      hasPushed = true;

      ctx.github.pushByHand('example/kettle', {
        branch: 'repo-sync/zgeoff-tools',
        files: { 'NOTES.md': 'mine\n' },
      });
    }
  });

  const code = await ctx.run({});

  expect([
    code,
    ctx.github.readFiles('example/kettle', 'heads/repo-sync/zgeoff-tools'),
  ]).toStrictEqual([0, expect.objectContaining({ 'NOTES.md': 'mine\n' })]);

  expect(ctx.summary.join('')).toContain('held');
});

test('it leaves auto-merge as it was on a held pull request when the branch write is rejected', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', { files: { 'README.md': 'kettle\n' } });

  await ctx.run({ SYNC_SHA: ctx.checkout.olderCommit });

  const armedHead = ctx.github.readBranchHead('example/kettle', 'repo-sync/zgeoff-tools');
  let hasPushed = false;

  ctx.github.onRequest((request) => {
    if (request.path === '/graphql' && !hasPushed) {
      hasPushed = true;

      ctx.github.pushByHand('example/kettle', {
        branch: 'repo-sync/zgeoff-tools',
        files: { 'NOTES.md': 'mine\n' },
      });
    }
  });

  await ctx.run({});

  expect(ctx.github.readPulls('example/kettle')[0]?.autoMergeHead).toBe(armedHead);
});

test('it leaves a repo alone whose main pins a commit newer than the synced one', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', {
    files: {
      ...ctx.checkout.desiredFiles,
      '.editorconfig': 'root = false\n',
      '.github/workflows/guard.yml': ctx.checkout.readGuardText(ctx.checkout.newerCommit),
    },
  });

  const code = await ctx.run({});

  expect([code, ctx.github.readWrites()]).toStrictEqual([0, []]);
});

test('it removes a file that an earlier manifest delivered and the current one dropped', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', {
    files: { 'old.txt': 'old text\n', 'keep.txt': 'mine\n' },
  });

  await ctx.run({});

  const files = ctx.github.readFiles('example/kettle', 'heads/repo-sync/zgeoff-tools');

  expect(Object.keys(files)).toContain('keep.txt');
  expect(Object.keys(files)).not.toContain('old.txt');
});

test('it delivers an opt-in entry the registry includes and leaves out an entry it skips', async () => {
  const ctx = await setupTest({
    'example/kettle': { central: true, include: ['extra'], skip: ['socket'] },
  });

  ctx.github.addRepo('example/kettle', { files: {} });

  await ctx.run({});

  const files = ctx.github.readFiles('example/kettle', 'heads/repo-sync/zgeoff-tools');

  expect([files['extra.txt'], files['socket.yml']]).toStrictEqual(['extra\n', undefined]);
});

test('it syncs a repo that only the tip of main marks central, not the synced commit', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', { files: {} });

  const text = await readFile(join(ctx.checkout.path, 'sync/repos.json'), 'utf8');

  await ctx.run({});

  expect([text, ctx.github.probeBranch('example/kettle', 'repo-sync/zgeoff-tools')]).toStrictEqual([
    '{}',
    true,
  ]);
});

test('it ignores an open pull request of the sync branch that targets another branch', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', { files: ctx.checkout.desiredFiles });
  ctx.github.createBranch('example/kettle', 'repo-sync/zgeoff-tools');
  ctx.github.openPullRequest('example/kettle', { head: 'repo-sync/zgeoff-tools', base: 'release' });

  const code = await ctx.run({});

  expect([code, ctx.github.readWrites()]).toStrictEqual([0, []]);
  expect(ctx.github.readPulls('example/kettle').map((pull) => pull.state)).toStrictEqual(['open']);
});

test('it leaves a pull request alone, auto-merge included, when its branch pins a newer commit', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', { files: { 'README.md': 'kettle\n' } });

  await ctx.run({ SYNC_SHA: ctx.checkout.newerCommit });

  ctx.github.turnOffAutoMerge('example/kettle', 1);

  const writesBefore = ctx.github.readWrites().length;

  const code = await ctx.run({});

  expect([
    code,
    ctx.github.readWrites().length,
    ctx.github.readPulls('example/kettle')[0]?.autoMergeHead,
  ]).toStrictEqual([0, writesBefore, null]);

  expect(ctx.summary.join('')).toContain('pending');
});

test('it fails a repo whose newer-pinned branch adds a workflow with no marker', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', { files: { 'README.md': 'kettle\n' } });

  await ctx.run({ SYNC_SHA: ctx.checkout.newerCommit });

  ctx.github.pushByHand('example/kettle', {
    branch: 'repo-sync/zgeoff-tools',
    files: { '.github/workflows/extra.yml': 'name: Extra\njobs: {}\n' },
    asBot: true,
    isSigned: true,
  });

  const code = await ctx.run({});

  expect(code).toBe(1);
  expect(ctx.summary.join('')).toContain('.github/workflows/extra.yml');
});

test('it leaves a newer-pinned branch alone when it adds a workflow that opens with the marker', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', { files: { 'README.md': 'kettle\n' } });

  await ctx.run({ SYNC_SHA: ctx.checkout.newerCommit });

  ctx.github.pushByHand('example/kettle', {
    branch: 'repo-sync/zgeoff-tools',
    files: {
      '.github/workflows/extra.yml':
        '# repo-sync delivers this file from zgeoff/tools\nname: Extra\njobs: {}\n',
    },
    asBot: true,
    isSigned: true,
  });

  const code = await ctx.run({});

  expect(code).toBe(0);
  expect(ctx.summary.join('')).toContain('pending');
});

test('it refreshes the text and turns auto-merge back on for a pull request that already holds the desired files', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', { files: { 'README.md': 'kettle\n' } });

  await ctx.run({});

  const [written] = ctx.github.readPulls('example/kettle');

  ctx.github.turnOffAutoMerge('example/kettle', 1);
  ctx.github.editPullRequestText('example/kettle', 1, { title: 'by hand', body: 'my notes' });

  const code = await ctx.run({});

  const [refreshed] = ctx.github.readPulls('example/kettle');

  expect([code, refreshed?.title, refreshed?.body, refreshed?.autoMergeHead]).toStrictEqual([
    0,
    written?.title,
    written?.body,
    ctx.github.readBranchHead('example/kettle', 'repo-sync/zgeoff-tools'),
  ]);
});

test('it fails a repo whose main gains a newer pin before the branch is written', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', { files: { 'README.md': 'kettle\n' } });

  let hasPushed = false;

  ctx.github.onRequest((request) => {
    if (request.method === 'POST' && request.path.endsWith('/git/commits') && !hasPushed) {
      hasPushed = true;

      ctx.github.pushByHand('example/kettle', {
        branch: 'main',
        files: {
          '.github/workflows/guard.yml': ctx.checkout.readGuardText(ctx.checkout.newerCommit),
        },
      });
    }
  });

  const code = await ctx.run({});

  expect([code, ctx.github.probeBranch('example/kettle', 'repo-sync/zgeoff-tools')]).toStrictEqual([
    1,
    false,
  ]);

  expect(ctx.output.join('')).toContain('main moved during the run');
});

test('it takes the branch back when main gains a newer pin as the branch is written', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', { files: { 'README.md': 'kettle\n' } });

  let hasPushed = false;

  ctx.github.onRequest((request) => {
    if (request.method === 'POST' && request.path.endsWith('/git/refs') && !hasPushed) {
      hasPushed = true;

      ctx.github.pushByHand('example/kettle', {
        branch: 'main',
        files: {
          '.github/workflows/guard.yml': ctx.checkout.readGuardText(ctx.checkout.newerCommit),
        },
      });
    }
  });

  const code = await ctx.run({});

  expect([
    code,
    ctx.github.probeBranch('example/kettle', 'repo-sync/zgeoff-tools'),
    ctx.github.readPulls('example/kettle'),
  ]).toStrictEqual([1, false, []]);

  expect(ctx.output.join('')).toContain('main moved during the run');
});

test('it opens no auto-merge when main gains a newer pin as the pull request opens', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', { files: { 'README.md': 'kettle\n' } });

  let hasPushed = false;

  ctx.github.onRequest((request) => {
    if (request.method === 'POST' && request.path.endsWith('/pulls') && !hasPushed) {
      hasPushed = true;

      ctx.github.pushByHand('example/kettle', {
        branch: 'main',
        files: {
          '.github/workflows/guard.yml': ctx.checkout.readGuardText(ctx.checkout.newerCommit),
        },
      });
    }
  });

  const code = await ctx.run({});

  expect([
    code,
    ctx.github.probeBranch('example/kettle', 'repo-sync/zgeoff-tools'),
    ctx.github.readPulls('example/kettle').map((pull) => pull.autoMergeHead),
  ]).toStrictEqual([1, false, [null]]);

  expect(ctx.output.join('')).toContain('main moved during the run');
});

test('it holds a pull request when a person pushes to the branch while the run closes it', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', { files: { 'README.md': 'kettle\n' } });

  await ctx.run({});

  ctx.github.mergeBranch('example/kettle', 'repo-sync/zgeoff-tools');

  ctx.github.onRequest((request) => {
    if (request.method === 'POST' && request.path === '/graphql') {
      ctx.github.pushByHand('example/kettle', {
        branch: 'repo-sync/zgeoff-tools',
        files: { 'NOTES.md': 'mine\n' },
      });
    }
  });

  const code = await ctx.run({});

  expect([
    code,
    ctx.github.readPulls('example/kettle').map((pull) => pull.state),
    ctx.github.readFiles('example/kettle', 'heads/repo-sync/zgeoff-tools')['NOTES.md'],
  ]).toStrictEqual([0, ['open'], 'mine\n']);

  expect(ctx.summary.join('')).toContain('held');
});

test('it holds a branch whose person commit sits beyond the first page of the comparison', async () => {
  const ctx = await setupTest(
    { 'example/kettle': { central: true, include: [], skip: [] } },
    { pageLimit: 1 },
  );

  ctx.github.addRepo('example/kettle', { files: { 'README.md': 'kettle\n' } });

  await ctx.run({});

  ctx.github.pushByHand('example/kettle', {
    branch: 'repo-sync/zgeoff-tools',
    files: { 'NOTES.md': 'mine\n' },
  });

  const head = ctx.github.readBranchHead('example/kettle', 'repo-sync/zgeoff-tools');

  await ctx.run({ SYNC_SHA: ctx.checkout.olderCommit });

  expect(ctx.github.readBranchHead('example/kettle', 'repo-sync/zgeoff-tools')).toBe(head);
  expect(ctx.summary.join('')).toContain('held');
});

test('it holds a branch whose commit carries the bot login but no signature', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', { files: { 'README.md': 'kettle\n' } });

  await ctx.run({});

  ctx.github.pushByHand('example/kettle', {
    branch: 'repo-sync/zgeoff-tools',
    files: { 'NOTES.md': 'mine\n' },
    asBot: true,
  });

  const head = ctx.github.readBranchHead('example/kettle', 'repo-sync/zgeoff-tools');

  await ctx.run({ SYNC_SHA: ctx.checkout.olderCommit });

  expect(ctx.github.readBranchHead('example/kettle', 'repo-sync/zgeoff-tools')).toBe(head);
  expect(ctx.summary.join('')).toContain('held');
});

test('it keeps a workflow that names the old repo-sync workflow only in a comment', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  const own =
    '# Used to call the repo-sync workflow of zgeoff/tools/.github/workflows/repo-sync.yml\nname: Mine\n';

  ctx.github.addRepo('example/kettle', { files: { '.github/workflows/repo-sync.yml': own } });

  await ctx.run({});

  const files = ctx.github.readFiles('example/kettle', 'heads/repo-sync/zgeoff-tools');

  expect(files['.github/workflows/repo-sync.yml']).toBe(own);
});

test('it removes a retired copy of a skill file that an earlier manifest took from zgeoff/skills', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', {
    files: { '.claude/skills/kettle/SKILL.md': '# Kettle\n', 'keep.txt': 'mine\n' },
  });

  await ctx.run({}, ctx.checkout.skillsPath);

  const files = ctx.github.readFiles('example/kettle', 'heads/repo-sync/zgeoff-tools');

  expect(Object.keys(files)).not.toContain('.claude/skills/kettle/SKILL.md');
});

test('it keeps a retired skill copy when the run has no zgeoff/skills checkout', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', {
    files: { '.claude/skills/kettle/SKILL.md': '# Kettle\n' },
  });

  await ctx.run({});

  const files = ctx.github.readFiles('example/kettle', 'heads/repo-sync/zgeoff-tools');

  expect(files['.claude/skills/kettle/SKILL.md']).toBe('# Kettle\n');
});

test('it reads no blob of a file that the current manifest delivers when it looks for retired files', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.addRepo('example/kettle', { files: ctx.checkout.desiredFiles });

  const sha = ctx.github.readBlobSha('example/kettle', 'heads/main', '.editorconfig');

  await ctx.run({}, ctx.checkout.skillsPath);

  expect(ctx.github.requests.map((request) => request.path)).not.toContain(
    `/repos/example/kettle/git/blobs/${sha}`,
  );
});

test('it warns of every installed repo the registry lacks, across pages, archived ones and zgeoff/tools included', async () => {
  const ctx = await setupTest(
    { 'example/kettle': { central: false, include: [], skip: [] } },
    { pageLimit: 1 },
  );

  ctx.github.addRepo('example/kettle', { files: {} });
  ctx.github.addRepo('example/second', { files: {} });
  ctx.github.addRepo('example/stray', { files: {}, installation: 2 });
  ctx.github.addRepo('example/retired', { files: {}, installation: 3, isArchived: true });
  ctx.github.addRepo('zgeoff/tools', { files: {}, installation: 4 });

  await ctx.run({ EVENT: 'schedule' });

  const warned = ctx.output
    .join('')
    .split('\n')
    .filter((line) => line.startsWith('::warning::'))
    .map((line) =>
      line.replace(/^::warning::The sync App is installed on (?<repo>\S+),.*$/u, '$<repo>'),
    );

  expect(warned).toStrictEqual([
    'example/retired',
    'example/second',
    'example/stray',
    'zgeoff/tools',
  ]);
});
