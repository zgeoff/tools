import { expect, test } from 'bun:test';
import { waitFor } from './wait-for.ts';

function setupTest() {
  return { state: { ready: false } };
}

test('it resolves once the condition holds', async () => {
  const ctx = setupTest();
  const waiting = waitFor(() => ctx.state.ready);

  ctx.state.ready = true;

  await expect(waiting).toResolve();
});

test('it rejects when the condition never holds', async () => {
  await expect(waitFor(() => false, 20)).rejects.toThrow('the condition did not hold within 20 ms');
});
