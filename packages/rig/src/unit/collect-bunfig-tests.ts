import { posix } from 'node:path';
import type { BunfigDeclaration } from '../types.ts';
import { collectTestRuns } from './collect-test-runs.ts';
import type { RelatedTest } from './types.ts';

export interface BunfigTestRequest {
  readonly bunfigs: readonly BunfigDeclaration[];

  readonly trackedFiles: readonly string[];

  readonly unitTests: readonly string[];
}

// A bunfig reaches every test that runs under it, and no import names it, so the run takes a spread
// of those tests: the first test of each package, then the second of each, and so on. A cut to the
// cap then still starts tests in every package, and a broken preload fails any of them.
export function collectBunfigTests(
  bunfig: string,
  request: Readonly<BunfigTestRequest>,
): RelatedTest[] {
  const isPackageBunfig = posix.basename(bunfig) === 'bunfig.toml';
  const folder = posix.dirname(bunfig) === '.' ? '' : posix.dirname(bunfig);

  const tests = collectTestRuns({
    bunfigs: request.bunfigs,
    trackedFiles: request.trackedFiles,
    tests: request.unitTests,
    isDiscovery: false,
  })
    .filter(
      (testRun) =>
        testRun.bunfig === bunfig ||
        (isPackageBunfig && testRun.bunfig === null && testRun.folder === folder),
    )
    .flatMap((testRun) => testRun.files ?? []);

  return collectSpread(tests, request.trackedFiles).map((test) => ({
    kind: 'bunfig',
    test,
    bunfig,
  }));
}

function collectSpread(tests: readonly string[], trackedFiles: readonly string[]): string[] {
  const packageFolders = trackedFiles
    .filter((file) => file === 'package.json' || file.endsWith('/package.json'))
    .map((file) => posix.dirname(file))
    .toSorted((first, second) => second.length - first.length);

  const byPackage = new Map<string, string[]>();

  for (const test of tests.toSorted()) {
    const owner =
      packageFolders.find((folder) => folder !== '.' && test.startsWith(`${folder}/`)) ?? '.';

    byPackage.set(owner, [...(byPackage.get(owner) ?? []), test]);
  }

  const queues = [...byPackage.entries()]
    .toSorted(([first], [second]) => first.localeCompare(second))
    .map(([, queued]) => queued);

  const longest = Math.max(0, ...queues.map((queued) => queued.length));

  return Array.from({ length: longest }, (_, index) =>
    queues.flatMap((queued) => queued.slice(index, index + 1)),
  ).flat();
}
