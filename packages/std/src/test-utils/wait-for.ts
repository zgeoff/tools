// Polls until the condition holds, and fails after timeoutMs. For a test that waits on code that
// runs on promises and has no event to wait on.
export async function waitFor(isReady: () => boolean, timeoutMs = 2000): Promise<void> {
  const startedAtMs = performance.now();

  while (!isReady()) {
    if (performance.now() - startedAtMs > timeoutMs) {
      throw new Error(`the condition did not hold within ${timeoutMs} ms`);
    }

    await Bun.sleep(1);
  }
}
