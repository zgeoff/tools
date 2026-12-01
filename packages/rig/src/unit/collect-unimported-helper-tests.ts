import { posix } from 'node:path';
import type { BunfigTestRequest } from './collect-bunfig-tests.ts';
import { collectBunfigTests } from './collect-bunfig-tests.ts';
import { collectTestRuns } from './collect-test-runs.ts';
import type { RelatedTest } from './types.ts';

// A helper that no unit test imports can still reach tests, as a preload does or through an import
// whose path the code builds at run time, so the run takes a spread of the tests under the bunfig
// that a test beside the helper would run under.
export function collectUnimportedHelperTests(
  helper: string,
  request: Readonly<BunfigTestRequest>,
): RelatedTest[] {
  const [helperRun] = collectTestRuns({
    bunfigs: request.bunfigs,
    trackedFiles: request.trackedFiles,
    tests: [helper],
    isDiscovery: false,
  });

  if (helperRun === undefined) {
    return [];
  }

  const bunfig = helperRun.bunfig ?? posix.join(helperRun.folder, 'bunfig.toml');

  return collectBunfigTests(bunfig, request).map((entry) => ({
    kind: 'unimported',
    test: entry.test,
    helper,
    bunfig,
  }));
}
