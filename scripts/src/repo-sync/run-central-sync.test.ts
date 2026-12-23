import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createFakeClock } from '@zgeoff/testing/clock';
import { createFakeGitHub } from '@zgeoff/testing/github';
import type { FakeGitHubOptions } from '@zgeoff/testing/github';
import { runCommand } from '../ci/run-command.ts';
import { createStubToolsCheckout } from '../test-utils/create-stub-tools-checkout.ts';
import { network } from '../test-utils/mocks/network.ts';
import { runBeforeRequest } from '../test-utils/run-before-request.ts';
import { seedPushedCommit } from '../test-utils/seed-pushed-commit.ts';
import { readMainRegistry } from './central/read-main-registry.ts';
import { runCentralSync } from './run-central-sync.ts';

async function setupTest(registry: Record<string, unknown>, options: FakeGitHubOptions = {}) {
  const clock = createFakeClock({ startMs: 1_000_000_000 });
  const github = createFakeGitHub({ clock, ...options });

  network.use(...github.handlers);

  const app = github.apps.seed({ clientID: 'Iv1.tea', slug: 'tea-sync' });

  github.installations.seed({
    id: 7,
    appID: app.id,
    account: 'example',
    permissions: { contents: 'write', pull_requests: 'write', workflows: 'write' },
  });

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
        REPO_SYNC_APP_PRIVATE_KEY: app.privateKey,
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
      readNowSeconds: () => clock.now() / 1000,
      writeOutput: (text) => {
        output.push(text);
      },
    });

  // The head of a branch of example/kettle.
  const readHead = (name: string) => github.branches.read({ repo: 'example/kettle', name })?.sha;

  const readFiles = (name: string) =>
    github.commits.read({ repo: 'example/kettle', sha: readHead(name) ?? '' })?.files;

  // The messages of the commits that a branch holds beyond main, oldest first.
  const readMessages = (name: string) => {
    const messages: string[] = [];
    let sha = readHead(name) ?? '';

    while (sha !== '' && sha !== readHead('main')) {
      const commit = github.commits.read({ repo: 'example/kettle', sha });

      messages.unshift(commit?.message ?? '');

      // A merge commit ends the walk, so the messages under it go missing from the result.
      sha = commit?.parents.length === 1 ? (commit.parents[0] ?? '') : '';
    }

    return messages;
  };

  // The head that each request to turn on auto-merge is bound to, oldest first. The fake accepts a
  // request bound to none, which shows here as undefined.
  const readArmedHeads = (): (string | undefined)[] =>
    github.requests
      .filter((request) => request.body.includes('enablePullRequestAutoMerge'))
      .map(
        (request) =>
          /expectedHeadOid: \$head .*"head":"(?<head>[0-9a-f]+)"/u.exec(request.body)?.groups?.[
            'head'
          ],
      );

  // Every request but a read, the minting of a token included.
  const readWrites = () =>
    github.requests
      .filter((request) => request.method !== 'GET')
      .map((request) => `${request.method} ${request.path}`);

  return {
    github,
    app,
    checkout,
    run,
    output,
    summary,
    readHead,
    readFiles,
    readMessages,
    readArmedHeads,
    readWrites,
  };
}

test('it opens a pull request with one commit per entry for a central repo that is behind', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: { 'README.md': 'kettle\n' },
  });

  const code = await ctx.run({});

  expect(code).toBe(0);

  expect(ctx.readFiles('repo-sync/zgeoff-tools')).toStrictEqual({
    'README.md': 'kettle\n',
    ...ctx.checkout.desiredFiles,
  });

  expect(ctx.github.pulls.list({ repo: 'example/kettle' })).toMatchObject([
    { head: 'repo-sync/zgeoff-tools', base: 'main', autoMerge: { mergeMethod: 'squash' } },
  ]);

  expect(ctx.readArmedHeads()).toStrictEqual([ctx.readHead('repo-sync/zgeoff-tools')]);
});

test('it mints a token for the one repo, with the writes that a sync makes', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({ fullName: 'example/kettle', private: true, files: {} });
  ctx.github.repos.seed({ fullName: 'example/other', private: true, files: {} });

  await ctx.run({});

  expect(ctx.github.tokens.list()).toStrictEqual([
    {
      token: expect.any(String),
      installationID: 7,
      expiresAt: expect.any(String),
      repos: ['example/kettle'],
      permissions: { contents: 'write', pull_requests: 'write', workflows: 'write' },
    },
  ]);
});

test('it commits each manifest entry on its own, in manifest order', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: { 'README.md': 'kettle\n' },
  });

  await ctx.run({});

  expect(ctx.readMessages('repo-sync/zgeoff-tools')).toStrictEqual([
    expect.stringContaining('editorconfig'),
    expect.stringContaining('socket'),
    expect.stringContaining('guard'),
    expect.stringContaining('note'),
  ]);
});

test('it opens a pull request that names the synced commit and turns on auto-merge', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: { 'README.md': 'kettle\n' },
  });

  await ctx.run({});

  const pulls = ctx.github.pulls.list({ repo: 'example/kettle' });

  expect(pulls).toStrictEqual([
    expect.objectContaining({
      state: 'open',
      head: 'repo-sync/zgeoff-tools',
      autoMerge: expect.objectContaining({ enabledBy: 'tea-sync[bot]', mergeMethod: 'squash' }),
    }),
  ]);

  expect(pulls[0]?.body).toContain(ctx.checkout.commit);
  expect(ctx.readArmedHeads()).toStrictEqual([ctx.readHead('repo-sync/zgeoff-tools')]);
});

test('it makes no write call for a repo that already holds every file', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: ctx.checkout.desiredFiles,
  });

  const code = await ctx.run({});

  expect([code, ctx.readWrites()]).toStrictEqual([0, ['POST /app/installations/7/access_tokens']]);
  expect(ctx.summary.join('')).toContain('current');
});

test('it leaves a pull request that already holds the desired files alone', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: { 'README.md': 'kettle\n' },
  });

  await ctx.run({});

  const before = ctx.readHead('repo-sync/zgeoff-tools');
  const writesBefore = ctx.readWrites().length;

  const code = await ctx.run({});

  expect([code, ctx.readHead('repo-sync/zgeoff-tools')]).toStrictEqual([0, before]);

  expect(ctx.readWrites().slice(writesBefore)).toStrictEqual([
    'POST /app/installations/7/access_tokens',
  ]);

  expect(ctx.summary.join('')).toContain('pending');
});

test('it holds a branch that a person pushed to, and writes nothing', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: { 'README.md': 'kettle\n' },
  });

  await ctx.run({});

  seedPushedCommit(
    ctx.github,
    { repo: 'example/kettle', name: 'repo-sync/zgeoff-tools' },
    { files: { 'NOTES.md': 'mine\n' }, authorLogin: 'mira', verified: true },
  );

  const head = ctx.readHead('repo-sync/zgeoff-tools');
  const writesBefore = ctx.readWrites().length;

  const code = await ctx.run({});

  expect([code, ctx.readHead('repo-sync/zgeoff-tools')]).toStrictEqual([0, head]);

  expect(ctx.readWrites().slice(writesBefore)).toStrictEqual([
    'POST /app/installations/7/access_tokens',
  ]);

  expect(ctx.summary.join('')).toContain('held');
});

test('it fails a repo whose branch holds a person commit with no pull request open', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: { 'README.md': 'kettle\n' },
  });

  ctx.github.branches.seed({ repo: 'example/kettle', name: 'repo-sync/zgeoff-tools' });

  seedPushedCommit(
    ctx.github,
    { repo: 'example/kettle', name: 'repo-sync/zgeoff-tools' },
    { files: { 'NOTES.md': 'mine\n' }, authorLogin: 'mira', verified: true },
  );

  const code = await ctx.run({});

  expect([code, ctx.readWrites()]).toStrictEqual([1, ['POST /app/installations/7/access_tokens']]);
});

test('it rebuilds the branch of an open pull request when the synced commit changes the files', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: { 'README.md': 'kettle\n' },
  });

  await ctx.run({ SYNC_SHA: ctx.checkout.olderCommit });

  const stale = ctx.readHead('repo-sync/zgeoff-tools');

  await ctx.run({});

  expect(ctx.readHead('repo-sync/zgeoff-tools')).not.toBe(stale);

  expect(ctx.readFiles('repo-sync/zgeoff-tools')).toStrictEqual({
    'README.md': 'kettle\n',
    ...ctx.checkout.desiredFiles,
  });

  expect(ctx.github.pulls.list({ repo: 'example/kettle' })).toHaveLength(1);
});

test('it closes the pull request and removes the branch once main holds every file', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: { 'README.md': 'kettle\n' },
  });

  await ctx.run({});

  seedPushedCommit(
    ctx.github,
    { repo: 'example/kettle', name: 'main' },
    { files: ctx.readFiles('repo-sync/zgeoff-tools') ?? {}, authorLogin: 'mira', verified: true },
  );

  await ctx.run({});

  expect(ctx.github.pulls.list({ repo: 'example/kettle' }).map((pull) => pull.state)).toStrictEqual(
    ['closed'],
  );

  expect(ctx.readHead('repo-sync/zgeoff-tools')).toBeUndefined();
});

test('it skips a repo that is not central, and calls no repo API for it', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: false, include: [], skip: [] } });

  ctx.github.repos.seed({ fullName: 'example/kettle', private: true, files: {} });

  const code = await ctx.run({});

  expect(code).toBe(0);
  expect(ctx.github.requests.map((request) => request.path)).toStrictEqual(['/app']);
  expect(ctx.summary.join('')).toContain('not-central');
});

test('it skips a central repo that the REPOS subset leaves out', async () => {
  const ctx = await setupTest({
    'example/kettle': { central: true, include: [], skip: [] },
    'example/other': { central: true, include: [], skip: [] },
  });

  ctx.github.repos.seed({ fullName: 'example/kettle', private: true, files: {} });
  ctx.github.repos.seed({ fullName: 'example/other', private: true, files: {} });

  await ctx.run({ REPOS: 'example/other' });

  expect(
    ctx.github.branches.list({ name: 'repo-sync/zgeoff-tools' }).map((branch) => branch.repo),
  ).toStrictEqual(['example/other']);
});

test('it syncs the other repos and exits 1 when one repo fails', async () => {
  const ctx = await setupTest({
    'example/a-missing': { central: true, include: [], skip: [] },
    'example/kettle': { central: true, include: [], skip: [] },
  });

  ctx.github.repos.seed({ fullName: 'example/kettle', private: true, files: {} });

  const code = await ctx.run({});

  expect([code, ctx.readHead('repo-sync/zgeoff-tools')]).toStrictEqual([1, expect.any(String)]);
  expect(ctx.output.join('')).toContain('example/a-missing');
});

test('it writes a delivered file at the real path when a parent folder is a symlink', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: { '.claude/skills': { symlink: '../agents/skills' } },
  });

  await ctx.run({});

  expect(ctx.readFiles('repo-sync/zgeoff-tools')).toStrictEqual({
    '.claude/skills': { symlink: '../agents/skills' },
    '.editorconfig': 'root = true\n',
    '.github/workflows/guard.yml': ctx.checkout.readGuardText(ctx.checkout.commit),
    'agents/skills/note/SKILL.md': 'A note\n',
    'socket.yml': 'version: 2\n',
  });
});

test('it deletes the old repo-sync stub in its own commit', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  const stub = 'jobs:\n  sync:\n    uses: zgeoff/tools/.github/workflows/repo-sync.yml@main\n';

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: { '.github/workflows/repo-sync.yml': stub },
  });

  await ctx.run({});

  expect(ctx.readFiles('repo-sync/zgeoff-tools')).toStrictEqual(ctx.checkout.desiredFiles);

  expect(ctx.readMessages('repo-sync/zgeoff-tools')).toContainEqual(
    expect.stringContaining('remove the old repo-sync workflow'),
  );
});

test('it warns of an installed repo the registry lacks on the daily run only', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: ctx.checkout.desiredFiles,
  });

  ctx.github.repos.seed({ fullName: 'example/stray', private: true, files: {} });

  await ctx.run({ EVENT: 'schedule' });

  expect(ctx.output.join('')).toContain('example/stray');
});

test('it does not list installed repos on a run that is not the daily one', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: ctx.checkout.desiredFiles,
  });

  ctx.github.repos.seed({ fullName: 'example/stray', private: true, files: {} });

  await ctx.run({ EVENT: 'workflow_dispatch' });

  expect(ctx.output.join('')).not.toContain('example/stray');
});

test('it makes no write for a repo that holds every file when its recursive tree comes back truncated', async () => {
  const ctx = await setupTest(
    { 'example/kettle': { central: true, include: [], skip: [] } },
    { maxTreeEntries: 5 },
  );

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: { 'docs/a.md': 'a\n', ...ctx.checkout.desiredFiles },
  });

  const code = await ctx.run({});

  expect(
    ctx.github.requests.filter((request) => /\/git\/trees\/[0-9a-f]+$/u.test(request.path)),
  ).not.toBeEmpty();

  expect([code, ctx.readWrites()]).toStrictEqual([0, ['POST /app/installations/7/access_tokens']]);
});

test('it fails a repo and writes nothing when a folder of its truncated tree is truncated too', async () => {
  const ctx = await setupTest(
    { 'example/kettle': { central: true, include: [], skip: [] } },
    { maxTreeEntries: 1 },
  );

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: { 'docs/a.md': 'a\n', 'docs/b.md': 'b\n' },
  });

  const code = await ctx.run({});

  expect([code, ctx.readWrites()]).toStrictEqual([1, ['POST /app/installations/7/access_tokens']]);
  expect(ctx.summary.join('')).toContain('docs/ is truncated');
});

test('it holds a pull request when a person pushes to the branch between the read and the write', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: { 'README.md': 'kettle\n' },
  });

  await ctx.run({ SYNC_SHA: ctx.checkout.olderCommit });

  runBeforeRequest(ctx.github, 'POST /graphql', () => {
    seedPushedCommit(
      ctx.github,
      { repo: 'example/kettle', name: 'repo-sync/zgeoff-tools' },
      { files: { 'NOTES.md': 'mine\n' }, authorLogin: 'mira', verified: true },
    );
  });

  const code = await ctx.run({});

  expect([code, ctx.readFiles('repo-sync/zgeoff-tools')]).toStrictEqual([
    0,
    expect.objectContaining({ 'NOTES.md': 'mine\n' }),
  ]);

  expect(ctx.summary.join('')).toContain('held');
});

test('it leaves auto-merge as it was on a held pull request when the branch write is rejected', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: { 'README.md': 'kettle\n' },
  });

  await ctx.run({ SYNC_SHA: ctx.checkout.olderCommit });

  const armed = ctx.github.pulls.read({ repo: 'example/kettle', number: 1 })?.autoMerge;
  const armedHead = ctx.readHead('repo-sync/zgeoff-tools');
  const sentBefore = ctx.github.requests.length;

  runBeforeRequest(ctx.github, 'POST /graphql', () => {
    seedPushedCommit(
      ctx.github,
      { repo: 'example/kettle', name: 'repo-sync/zgeoff-tools' },
      { files: { 'NOTES.md': 'mine\n' }, authorLogin: 'mira', verified: true },
    );
  });

  await ctx.run({});

  const mutations = ctx.github.requests
    .slice(sentBefore)
    .filter((request) => request.path === '/graphql')
    .map((request) => request.body);

  expect(mutations).toStrictEqual([expect.stringContaining('updateRefs(')]);
  expect(armed).toMatchObject({ mergeMethod: 'squash' });

  expect(ctx.github.pulls.read({ repo: 'example/kettle', number: 1 })?.autoMerge).toStrictEqual(
    armed,
  );

  expect(ctx.readArmedHeads()).toStrictEqual([armedHead]);
});

test('it leaves a repo alone whose main pins a commit newer than the synced one', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: {
      ...ctx.checkout.desiredFiles,
      '.editorconfig': 'root = false\n',
      '.github/workflows/guard.yml': ctx.checkout.readGuardText(ctx.checkout.newerCommit),
    },
  });

  const code = await ctx.run({});

  expect([code, ctx.readWrites()]).toStrictEqual([0, ['POST /app/installations/7/access_tokens']]);
});

test('it removes a file that an earlier manifest delivered and the current one dropped', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: { 'old.txt': 'old text\n', 'keep.txt': 'mine\n' },
  });

  await ctx.run({});

  expect(ctx.readFiles('repo-sync/zgeoff-tools')).toStrictEqual({
    ...ctx.checkout.desiredFiles,
    'keep.txt': 'mine\n',
  });
});

test('it delivers an opt-in entry the registry includes and leaves out an entry it skips', async () => {
  const ctx = await setupTest({
    'example/kettle': { central: true, include: ['extra'], skip: ['socket'] },
  });

  ctx.github.repos.seed({ fullName: 'example/kettle', private: true, files: {} });

  await ctx.run({});

  const files = ctx.readFiles('repo-sync/zgeoff-tools');

  expect([files?.['extra.txt'], files?.['socket.yml']]).toStrictEqual(['extra\n', undefined]);
});

test('it syncs a repo that only the tip of main marks central, not the synced commit', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({ fullName: 'example/kettle', private: true, files: {} });

  const text = await readFile(join(ctx.checkout.path, 'sync/repos.json'), 'utf8');

  await ctx.run({});

  expect([text, ctx.readHead('repo-sync/zgeoff-tools')]).toStrictEqual(['{}', expect.any(String)]);
});

test('it ignores an open pull request of the sync branch that targets another branch', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: ctx.checkout.desiredFiles,
  });

  ctx.github.branches.seed({ repo: 'example/kettle', name: 'release' });
  ctx.github.branches.seed({ repo: 'example/kettle', name: 'repo-sync/zgeoff-tools' });

  ctx.github.pulls.seed({
    repo: 'example/kettle',
    head: 'repo-sync/zgeoff-tools',
    base: 'release',
  });

  const code = await ctx.run({});

  expect([code, ctx.readWrites()]).toStrictEqual([0, ['POST /app/installations/7/access_tokens']]);

  expect(ctx.github.pulls.list({ repo: 'example/kettle' }).map((pull) => pull.state)).toStrictEqual(
    ['open'],
  );
});

test('it leaves a pull request alone, auto-merge included, when its branch pins a newer commit', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: { 'README.md': 'kettle\n' },
  });

  await ctx.run({ SYNC_SHA: ctx.checkout.newerCommit });

  ctx.github.pulls.update({ repo: 'example/kettle', number: 1 }, { autoMerge: null });

  const writesBefore = ctx.readWrites().length;

  const code = await ctx.run({});

  expect([
    code,
    ctx.readWrites().slice(writesBefore),
    ctx.github.pulls.list({ repo: 'example/kettle' }).map((pull) => pull.autoMerge),
  ]).toStrictEqual([0, ['POST /app/installations/7/access_tokens'], [null]]);

  expect(ctx.summary.join('')).toContain('pending');
});

test('it fails a repo whose newer-pinned branch adds a workflow with no marker', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: { 'README.md': 'kettle\n' },
  });

  await ctx.run({ SYNC_SHA: ctx.checkout.newerCommit });

  seedPushedCommit(
    ctx.github,
    { repo: 'example/kettle', name: 'repo-sync/zgeoff-tools' },
    {
      files: { '.github/workflows/extra.yml': 'name: Extra\njobs: {}\n' },
      authorLogin: 'tea-sync[bot]',
      verified: true,
    },
  );

  const code = await ctx.run({});

  expect(code).toBe(1);
  expect(ctx.summary.join('')).toContain('.github/workflows/extra.yml');
});

test('it leaves a newer-pinned branch alone when it adds a workflow that opens with the marker', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: { 'README.md': 'kettle\n' },
  });

  await ctx.run({ SYNC_SHA: ctx.checkout.newerCommit });

  seedPushedCommit(
    ctx.github,
    { repo: 'example/kettle', name: 'repo-sync/zgeoff-tools' },
    {
      files: {
        '.github/workflows/extra.yml':
          '# repo-sync delivers this file from zgeoff/tools\nname: Extra\njobs: {}\n',
      },
      authorLogin: 'tea-sync[bot]',
      verified: true,
    },
  );

  const code = await ctx.run({});

  expect(code).toBe(0);
  expect(ctx.summary.join('')).toContain('pending');
});

test('it refreshes the text and turns auto-merge back on for a pull request that already holds the desired files', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: { 'README.md': 'kettle\n' },
  });

  await ctx.run({});

  const [written] = ctx.github.pulls.list({ repo: 'example/kettle' });

  ctx.github.pulls.update({ repo: 'example/kettle', number: 1 }, { autoMerge: null });

  ctx.github.pulls.update(
    { repo: 'example/kettle', number: 1 },
    { title: 'by hand', body: 'my notes' },
  );

  const code = await ctx.run({});

  const [refreshed] = ctx.github.pulls.list({ repo: 'example/kettle' });

  expect([code, refreshed?.title, refreshed?.body, refreshed?.autoMerge]).toStrictEqual([
    0,
    written?.title,
    written?.body,
    expect.objectContaining({ enabledBy: 'tea-sync[bot]', mergeMethod: 'squash' }),
  ]);

  const head = ctx.readHead('repo-sync/zgeoff-tools');

  expect(ctx.readArmedHeads()).toStrictEqual([head, head]);
});

test('it fails a repo whose main gains a newer pin before the branch is written', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: { 'README.md': 'kettle\n' },
  });

  runBeforeRequest(ctx.github, 'POST /repos/example/kettle/git/commits', () => {
    seedPushedCommit(
      ctx.github,
      { repo: 'example/kettle', name: 'main' },
      {
        files: {
          '.github/workflows/guard.yml': ctx.checkout.readGuardText(ctx.checkout.newerCommit),
        },
        authorLogin: 'mira',
        verified: true,
      },
    );
  });

  const code = await ctx.run({});

  expect([code, ctx.readHead('repo-sync/zgeoff-tools')]).toStrictEqual([1, undefined]);
  expect(ctx.output.join('')).toContain('main moved during the run');
});

test('it takes the branch back when main gains a newer pin as the branch is written', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: { 'README.md': 'kettle\n' },
  });

  runBeforeRequest(ctx.github, 'POST /repos/example/kettle/git/refs', () => {
    seedPushedCommit(
      ctx.github,
      { repo: 'example/kettle', name: 'main' },
      {
        files: {
          '.github/workflows/guard.yml': ctx.checkout.readGuardText(ctx.checkout.newerCommit),
        },
        authorLogin: 'mira',
        verified: true,
      },
    );
  });

  const code = await ctx.run({});

  expect([
    code,
    ctx.readHead('repo-sync/zgeoff-tools'),
    ctx.github.pulls.list({ repo: 'example/kettle' }),
  ]).toStrictEqual([1, undefined, []]);

  expect(ctx.output.join('')).toContain('main moved during the run');
});

test('it opens no auto-merge when main gains a newer pin as the pull request opens', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: { 'README.md': 'kettle\n' },
  });

  runBeforeRequest(ctx.github, 'POST /repos/example/kettle/pulls', () => {
    seedPushedCommit(
      ctx.github,
      { repo: 'example/kettle', name: 'main' },
      {
        files: {
          '.github/workflows/guard.yml': ctx.checkout.readGuardText(ctx.checkout.newerCommit),
        },
        authorLogin: 'mira',
        verified: true,
      },
    );
  });

  const code = await ctx.run({});

  expect([
    code,
    ctx.readHead('repo-sync/zgeoff-tools'),
    ctx.github.pulls.list({ repo: 'example/kettle' }).map((pull) => pull.autoMerge),
  ]).toStrictEqual([1, undefined, [null]]);

  expect(ctx.output.join('')).toContain('main moved during the run');
});

test('it holds a pull request when a person pushes to the branch while the run closes it', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: { 'README.md': 'kettle\n' },
  });

  await ctx.run({});

  seedPushedCommit(
    ctx.github,
    { repo: 'example/kettle', name: 'main' },
    { files: ctx.readFiles('repo-sync/zgeoff-tools') ?? {}, authorLogin: 'mira', verified: true },
  );

  runBeforeRequest(ctx.github, 'POST /graphql', () => {
    seedPushedCommit(
      ctx.github,
      { repo: 'example/kettle', name: 'repo-sync/zgeoff-tools' },
      { files: { 'NOTES.md': 'mine\n' }, authorLogin: 'mira', verified: true },
    );
  });

  const code = await ctx.run({});

  expect([
    code,
    ctx.github.pulls.list({ repo: 'example/kettle' }).map((pull) => pull.state),
    ctx.readFiles('repo-sync/zgeoff-tools')?.['NOTES.md'],
  ]).toStrictEqual([0, ['open'], 'mine\n']);

  expect(ctx.summary.join('')).toContain('held');
});

test('it holds a branch whose person commit sits beyond the first page of the comparison', async () => {
  const ctx = await setupTest(
    { 'example/kettle': { central: true, include: [], skip: [] } },
    { maxPageSize: 1 },
  );

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: { 'README.md': 'kettle\n' },
  });

  await ctx.run({});

  seedPushedCommit(
    ctx.github,
    { repo: 'example/kettle', name: 'repo-sync/zgeoff-tools' },
    { files: { 'NOTES.md': 'mine\n' }, authorLogin: 'mira', verified: true },
  );

  const head = ctx.readHead('repo-sync/zgeoff-tools');

  await ctx.run({ SYNC_SHA: ctx.checkout.olderCommit });

  expect(ctx.readHead('repo-sync/zgeoff-tools')).toBe(head);
  expect(ctx.summary.join('')).toContain('held');
});

test('it holds a branch whose commit carries the bot login but no signature', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: { 'README.md': 'kettle\n' },
  });

  await ctx.run({});

  seedPushedCommit(
    ctx.github,
    { repo: 'example/kettle', name: 'repo-sync/zgeoff-tools' },
    { files: { 'NOTES.md': 'mine\n' }, authorLogin: 'tea-sync[bot]', verified: false },
  );

  const head = ctx.readHead('repo-sync/zgeoff-tools');

  await ctx.run({ SYNC_SHA: ctx.checkout.olderCommit });

  expect(ctx.readHead('repo-sync/zgeoff-tools')).toBe(head);
  expect(ctx.summary.join('')).toContain('held');
});

test('it keeps a workflow that names the old repo-sync workflow only in a comment', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  const own =
    '# Used to call the repo-sync workflow of zgeoff/tools/.github/workflows/repo-sync.yml\nname: Mine\n';

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: { '.github/workflows/repo-sync.yml': own },
  });

  await ctx.run({});

  const files = ctx.readFiles('repo-sync/zgeoff-tools');

  expect(files?.['.github/workflows/repo-sync.yml']).toBe(own);
});

test('it removes a retired copy of a skill file that an earlier manifest took from zgeoff/skills', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: { '.claude/skills/kettle/SKILL.md': '# Kettle\n', 'keep.txt': 'mine\n' },
  });

  await ctx.run({}, ctx.checkout.skillsPath);

  expect(ctx.readFiles('repo-sync/zgeoff-tools')).toStrictEqual({
    ...ctx.checkout.desiredFiles,
    'keep.txt': 'mine\n',
  });
});

test('it keeps a retired skill copy when the run has no zgeoff/skills checkout', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: { '.claude/skills/kettle/SKILL.md': '# Kettle\n' },
  });

  await ctx.run({});

  const files = ctx.readFiles('repo-sync/zgeoff-tools');

  expect(files?.['.claude/skills/kettle/SKILL.md']).toBe('# Kettle\n');
});

test('it reads no blob of a file that the current manifest delivers when it looks for retired files', async () => {
  const ctx = await setupTest({ 'example/kettle': { central: true, include: [], skip: [] } });

  ctx.github.repos.seed({
    fullName: 'example/kettle',
    private: true,
    files: ctx.checkout.desiredFiles,
  });

  // git names the blob, from the source of the file, so the test shares no hashing code with the run.
  const hashed = await runCommand(['git', 'hash-object', 'sync/editorconfig'], {
    cwd: ctx.checkout.path,
    env: { PATH: process.env['PATH'] },
  });

  const sha = hashed.stdout.trim();

  await ctx.run({}, ctx.checkout.skillsPath);

  expect(sha).toMatch(/^[0-9a-f]{40}$/u);

  expect(ctx.github.requests.map((request) => request.path)).not.toContain(
    `/repos/example/kettle/git/blobs/${sha}`,
  );
});

test('it warns of every installed repo the registry lacks, across pages, archived ones and zgeoff/tools included', async () => {
  const ctx = await setupTest(
    { 'example/kettle': { central: false, include: [], skip: [] } },
    { maxPageSize: 1 },
  );

  ctx.github.repos.seed({ fullName: 'example/kettle', private: true });
  ctx.github.repos.seed({ fullName: 'example/second', private: true });
  ctx.github.repos.seed({ fullName: 'acme/stray', private: true });
  ctx.github.repos.seed({ fullName: 'bakery/retired', private: true, archived: true });
  ctx.github.repos.seed({ fullName: 'zgeoff/tools', private: true });
  ctx.github.installations.seed({ appID: ctx.app.id, repos: ['acme/stray'] });
  ctx.github.installations.seed({ appID: ctx.app.id, repos: ['bakery/retired'] });
  ctx.github.installations.seed({ appID: ctx.app.id, repos: ['zgeoff/tools'] });

  await ctx.run({ EVENT: 'schedule' });

  const warned = ctx.output
    .join('')
    .split('\n')
    .filter((line) => line.startsWith('::warning::'))
    .map((line) =>
      line.replace(/^::warning::The sync App is installed on (?<repo>\S+),.*$/u, '$<repo>'),
    );

  expect(warned).toStrictEqual(['acme/stray', 'bakery/retired', 'example/second', 'zgeoff/tools']);
});
