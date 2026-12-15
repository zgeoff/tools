import { afterAll, afterEach, beforeAll } from 'bun:test';
import { FetchInterceptor } from '@mswjs/interceptors/fetch/web';
import { HttpResponse, http } from 'msw';
import { InterceptorSource, defineNetwork } from 'msw/experimental';
import { makeRoutedFetch } from './make-routed-fetch.ts';
import type { TestNetwork, TestNetworkOptions } from './types.ts';

const defaultPassthroughHosts = ['127.0.0.1', '[::1]', 'localhost'];

// Two networks patch the same fetch, so the process keeps a marker that any copy of this module
// can see.
const networkMarker = Symbol.for('@zgeoff/testing/fetch.network');

// Sets up the one msw network of the test process, and registers the hooks that enable it, reset
// it after each test and disable it. Call it only from a module that the test preload lists: a call
// from a test file registers the hooks for that file only.
export function createTestNetwork(options: TestNetworkOptions): TestNetwork {
  if (Reflect.has(globalThis, networkMarker)) {
    throw new Error(
      'a test network already exists in this process; two networks patch the same fetch',
    );
  }

  Reflect.set(globalThis, networkMarker, true);

  const unmatched: string[] = [];

  // msw lets an unmatched request for a common asset, such as a .json or .ts file, through under
  // every onUnhandledFrame strategy that rejects. A last handler that matches everything fails
  // the request instead, so none reaches a real server.
  const recordUnmatched = http.all('*', (info) => {
    unmatched.push(`${info.request.method} ${info.request.url}`);

    return HttpResponse.error();
  });

  const network = defineNetwork({
    sources: [new InterceptorSource({ interceptors: [new FetchInterceptor()] })],
    handlers: [...options.handlers, recordUnmatched],
    context: { quiet: true },
    onUnhandledFrame: 'error',
  });

  let nativeFetch: typeof fetch | null = null;
  let patchedFetch: typeof fetch | null = null;
  let activeRuns = 0;

  beforeAll(() => {
    // With --rerun-each and several files, Bun runs every preload beforeAll on the
    // first file and every afterAll on the last. Only the outer pair owns fetch.
    activeRuns++;

    if (activeRuns > 1) {
      return;
    }

    nativeFetch = globalThis.fetch;

    const native = nativeFetch;

    // The interceptor sends a passthrough() or bypass() request to the fetch it patched. Patch
    // over a fetch that rejects, so no such request reaches a real server. The routed fetch keeps
    // the native one for the passthrough hosts.
    globalThis.fetch = Object.assign(rejectPassthrough, { preconnect: native.preconnect });

    network.enable();

    patchedFetch = globalThis.fetch;

    globalThis.fetch = makeRoutedFetch({
      native,
      mocked: patchedFetch,
      passthroughHosts: options.passthroughHosts ?? defaultPassthroughHosts,
    });
  });

  afterEach(() => {
    network.resetHandlers();

    if (unmatched.length === 0) {
      return;
    }

    const requests = unmatched.map((label) => `  ${label}`).join('\n');

    unmatched.length = 0;
    throw new Error(`the test sent requests that no handler matches:\n${requests}`);
  });

  afterAll(() => {
    activeRuns--;

    if (activeRuns > 0) {
      return;
    }

    if (patchedFetch !== null) {
      globalThis.fetch = patchedFetch;
    }

    network.disable();

    // The disable put the rejecting fetch back, so put the real one back for the next file.
    if (nativeFetch !== null) {
      globalThis.fetch = nativeFetch;
    }
  });

  return { use: network.use };
}

function rejectPassthrough(input: string | URL | Request): Promise<Response> {
  const url = input instanceof Request ? input.url : input.toString();

  return Promise.reject(
    new Error(`the test network never passes a request through to a real server: ${url}`),
  );
}
