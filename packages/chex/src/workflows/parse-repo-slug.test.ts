import { expect, test } from 'bun:test';
import { parseRepoSlug } from './parse-repo-slug.ts';

function setupTest() {
  return { parseRepoSlug };
}

test.each([
  ['https://github.com/zgeoff/tools.git', 'zgeoff/tools'],
  ['https://github.com/zgeoff/tools', 'zgeoff/tools'],
  ['https://github.com/zgeoff/tools/\n', 'zgeoff/tools'],
  ['https://x-access-token:abc@github.com/acme/widgets.git', 'acme/widgets'],
  ['git@github.com:acme/widgets.git', 'acme/widgets'],
  ['ssh://git@github.com/acme/widgets.git', 'acme/widgets'],
  ['https://gitlab.com/zgeoff/tools.git', undefined],
  ['/srv/git/tools.git', undefined],
  ['', undefined],
])('#parseRepoSlug reads the remote %p as %p', (remoteURL, expected) => {
  const ctx = setupTest();

  expect(ctx.parseRepoSlug(remoteURL)).toBe(expected);
});
