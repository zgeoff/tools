import { makeIgnoreCheck } from '../config/make-ignore-check.ts';
import { hasLaneSuffix } from '../lanes/has-lane-suffix.ts';
import { pickE2EDirs } from '../programs/pick-e2e-dirs.ts';
import type { ResolvedLane, RigConfig } from '../types.ts';
import { isTestFile } from './is-test-file.ts';

export interface LaneTestFilesRequest {
  readonly config: RigConfig;

  readonly lane: Pick<ResolvedLane, 'name' | 'suffix'>;

  readonly isWorkspaceRepo: boolean;

  readonly trackedFiles: readonly string[];
}

// `rig init` and a lane's run both read this list, so init never adds a script for a lane that
// would then fail for want of tests.
export function collectLaneTestFiles(request: LaneTestFilesRequest): readonly string[] {
  const config = request.config;
  const lane = request.lane;
  const trackedFiles = request.trackedFiles;
  const e2eDirs = pickE2EDirs(trackedFiles, request.isWorkspaceRepo);
  const isIgnored = makeIgnoreCheck(config.ignore);

  const isUnderE2EDir = (file: string) =>
    e2eDirs.some((directory) => file.startsWith(`${directory}/`));

  const isClaimedBySuffix = (file: string) =>
    config.lanes.some((other) => other.suffix !== null && hasLaneSuffix(file, other.suffix));

  const testFiles = trackedFiles.filter((file) => isTestFile(file) && !isIgnored(file));
  const suffix = lane.suffix;

  if (suffix !== null) {
    return testFiles.filter((file) => hasLaneSuffix(file, suffix));
  }

  return lane.name === 'e2e'
    ? testFiles.filter((file) => isUnderE2EDir(file) && !isClaimedBySuffix(file))
    : testFiles.filter((file) => !isUnderE2EDir(file) && !isClaimedBySuffix(file));
}
