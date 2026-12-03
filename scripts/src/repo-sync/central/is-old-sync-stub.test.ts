import { expect, test } from 'bun:test';
import { isOldSyncStub } from './is-old-sync-stub.ts';

test('it recognises a workflow that calls the repo-sync workflow of zgeoff/tools', () => {
  const stub = [
    'name: Repo sync',
    'jobs:',
    '  sync:',
    '    uses: zgeoff/tools/.github/workflows/repo-sync.yml@main',
    '',
  ].join('\n');

  expect(isOldSyncStub(stub)).toBe(true);
});

test('it recognises a call that quotes the workflow reference', () => {
  const stub = [
    'jobs:',
    '  sync:',
    '    uses: "zgeoff/tools/.github/workflows/repo-sync.yml@0123456789012345678901234567890123456789"',
    '',
  ].join('\n');

  expect(isOldSyncStub(stub)).toBe(true);
});

test('it ignores a workflow that names the repo-sync workflow only in a comment', () => {
  const text = '# Replaces zgeoff/tools/.github/workflows/repo-sync.yml@main\nname: Tea\n';

  expect(isOldSyncStub(text)).toBe(false);
});

test('it ignores a workflow whose script text holds a line that looks like the call', () => {
  const text = [
    'name: Mine',
    'jobs:',
    '  note:',
    '    runs-on: ubuntu-latest',
    '    steps:',
    '      - run: |',
    '          echo the old stub held:',
    '          uses: zgeoff/tools/.github/workflows/repo-sync.yml@main',
    '',
  ].join('\n');

  expect(isOldSyncStub(text)).toBe(false);
});

test('it ignores a job that calls another workflow of zgeoff/tools', () => {
  const text = 'jobs:\n  checks:\n    uses: zgeoff/tools/.github/workflows/bun-checks.yml@main\n';

  expect(isOldSyncStub(text)).toBe(false);
});

test('it ignores a text that is not a workflow', () => {
  expect(isOldSyncStub('jobs: [unclosed\n')).toBe(false);
});

test('it ignores a workflow of the repo that calls no repo-sync workflow', () => {
  expect(isOldSyncStub('name: Repo sync of the garden\n')).toBe(false);
});
