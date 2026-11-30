import { expect, test } from 'bun:test';
import { renderSyncPullRequestBody } from './render-sync-pull-request-body.ts';

test('it names the tools commit and lists each synced entry', () => {
  const body = renderSyncPullRequestBody({
    commit: '0123456789abcdef0123456789abcdef01234567',
    synced: [{ name: 'editorconfig', description: 'The editor config' }],
  });

  expect(body).toBe(
    'Copied from zgeoff/tools at 0123456789abcdef0123456789abcdef01234567 by the repo-sync workflow; edit the source there, not this copy. Each commit syncs one entry or pins the calls to zgeoff/tools workflows to that commit:\n\n- `editorconfig`: The editor config',
  );
});
