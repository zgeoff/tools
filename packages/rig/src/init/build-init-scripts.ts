import { collectBenchFiles } from '../bench/collect-bench-files.ts';
import { collectEvalFiles } from '../eval/collect-eval-files.ts';
import { standardLanes } from '../lanes/standard-lanes.ts';
import type { ResolvedLane, RigConfig } from '../types.ts';
import { collectLaneTestFiles } from '../unit/collect-lane-test-files.ts';

export type PackageScripts = Readonly<Record<string, string>>;

// A lane the config adds always gets its script. A built-in lane gets one only when it holds a test
// file, so a repo without browser tests has no `test:browser` job, which would fail.
export function buildInitScripts(
  oldScripts: PackageScripts,
  config: RigConfig,
  trackedFiles: readonly string[],
  isWorkspaceRepo: boolean,
): PackageScripts {
  const laneScripts = config.lanes
    .filter(
      (lane) => lane.name !== 'unit' && isLaneWanted(lane, config, trackedFiles, isWorkspaceRepo),
    )
    .map((lane): [string, string] => [`test:${lane.name}`, `rig ${lane.name}`]);

  const benchScripts =
    collectBenchFiles(trackedFiles, isWorkspaceRepo).length > 0 ? { bench: 'rig bench' } : {};

  const evalScripts = collectEvalFiles(trackedFiles).length > 0 ? { eval: 'rig eval' } : {};

  const rigScripts: PackageScripts = {
    test: 'rig unit',
    'test:related': 'rig related',
    ...Object.fromEntries(laneScripts),
    ...benchScripts,
    ...evalScripts,
  };

  // Renovate reruns init on each rig bump, so a script the repo already defines stays as it is.
  const missingScripts = Object.entries(rigScripts).filter(
    ([name]) => !Object.hasOwn(oldScripts, name),
  );

  return { ...oldScripts, ...Object.fromEntries(missingScripts) };
}

function isLaneWanted(
  lane: ResolvedLane,
  config: RigConfig,
  trackedFiles: readonly string[],
  isWorkspaceRepo: boolean,
): boolean {
  if (!standardLanes.some((standard) => standard.name === lane.name)) {
    return true;
  }

  return collectLaneTestFiles({ config, lane, isWorkspaceRepo, trackedFiles }).length > 0;
}
