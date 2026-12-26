import { expect, test } from 'bun:test';
import { makeResolvingStub } from '@zgeoff/testing/mocks';
import type { URLOutcome } from '../ci/download-step-scripts.ts';
import { makeOutageURLReader } from './make-outage-url-reader.ts';

test('it answers HTTP 503 while the waits fall short of the outage', async () => {
  const reader = makeOutageURLReader(
    30_000,
    makeResolvingStub<URLOutcome>({ kind: 'read', text: '// boil\n' }),
  );

  await reader.wait(29_999);

  const outcome = await reader.readURL('https://raw.example/boil.ts');

  expect(outcome).toStrictEqual({ kind: 'failed', reason: 'HTTP 503' });
});

test('it serves each URL from the wrapped reader once the waits reach the outage', async () => {
  const reader = makeOutageURLReader(30_000, (url) => Promise.resolve({ kind: 'read', text: url }));

  await reader.wait(10_000);
  await reader.wait(20_000);

  const outcome = await reader.readURL('https://raw.example/boil.ts');

  expect(outcome).toStrictEqual({ kind: 'read', text: 'https://raw.example/boil.ts' });
});
