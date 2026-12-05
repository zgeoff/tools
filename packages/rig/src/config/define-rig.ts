import { isCommandName } from '../cli/is-command-name.ts';
import { standardLanes } from '../lanes/standard-lanes.ts';
import type { StandardLane } from '../lanes/standard-lanes.ts';
import type {
  BunfigDeclaration,
  LaneDeclaration,
  ProgramDeclaration,
  ResolvedLane,
  RigConfig,
  RigDeclaration,
} from '../types.ts';
import { bunfigDeclarationSchema } from './bunfig-declaration-schema.ts';
import { parseDuration } from './parse-duration.ts';
import { repoGlobSchema } from './repo-glob-schema.ts';

const laneNamePattern = /^[a-z][a-z0-9-]*$/u;

// A config file is outside input, so a bad value throws an error that names the lane and the field.
export function defineRig(declaration: RigDeclaration): RigConfig {
  const declared = Object.entries(declaration.lanes ?? {});

  for (const [name] of declared) {
    if (!laneNamePattern.test(name)) {
      throw new Error(
        `rig.config.ts: the lane name "${name}" must be lowercase letters, digits and dashes, starting with a letter`,
      );
    }

    if (isCommandName(name)) {
      throw new Error(
        `rig.config.ts: the lane name "${name}" is a rig command, so \`rig ${name}\` could never run the lane`,
      );
    }
  }

  const lanes = [
    ...standardLanes.map((standard) =>
      resolveStandardLane(standard, declaration.lanes?.[standard.name]),
    ),
    ...declared
      .filter(([name]) => !standardLanes.some((standard) => standard.name === name))
      .map(([name, laneDeclaration]) => resolveProjectLane(name, laneDeclaration)),
  ];

  assertDistinctSuffixes(lanes);

  const programs = Object.fromEntries(
    Object.entries(declaration.programs ?? {}).map(([name, program]) => [
      name,
      readProgram(name, program),
    ]),
  );

  return {
    ignore: (declaration.ignore ?? []).map((pattern) => readIgnorePattern(pattern)),
    bunfigs: (declaration.bunfigs ?? []).map((bunfig) => readBunfig(bunfig)),
    lanes,
    programs,
    benchLane: readBenchLane(declaration.bench?.lane, lanes),
  };
}

function resolveStandardLane(
  standard: StandardLane,
  declaration: LaneDeclaration | undefined,
): ResolvedLane {
  const declared = declaration ?? {};

  assertDirectoryLaneDeclaration(standard, declared);

  if (
    standard.name === 'browser' &&
    (declared.start !== undefined || declared.stop !== undefined)
  ) {
    throw new Error(
      'rig.config.ts: lane "browser" declares a start or a stop, but the browser lane has its hooks built in',
    );
  }

  return {
    name: standard.name,
    suffix:
      declared.suffix === undefined ? standard.suffix : readSuffix(standard.name, declared.suffix),
    limitMs:
      declared.limit === undefined ? standard.limitMs : readLimit(standard.name, declared.limit),
    parallel: standard.parallel,
    memory: readMemory(standard.name, declared.memory),
    testMemoryBytes: readTestMemory(standard.name, declared.testMemory),
    start: readModulePath(standard.name, 'start', declared.start),
    stop: readModulePath(standard.name, 'stop', declared.stop),
  };
}

// The unit lane runs what the other lanes leave, and the e2e lane runs its directories, so
// neither has a suffix, and the unit run takes no limit or hooks of its own.
const directoryLaneFields = new Map<string, readonly (keyof LaneDeclaration)[]>([
  ['unit', ['suffix', 'limit', 'start', 'stop']],
  ['e2e', ['suffix']],
]);

function assertDirectoryLaneDeclaration(
  standard: StandardLane,
  declaration: LaneDeclaration,
): void {
  for (const field of directoryLaneFields.get(standard.name) ?? []) {
    if (declaration[field] !== undefined) {
      throw new Error(
        `rig.config.ts: lane "${standard.name}" declares ${field}, which the ${standard.name} lane does not take`,
      );
    }
  }
}

const suffixPattern = /^\.[a-z0-9][a-z0-9-]*$/u;

const directoryLaneNames = standardLanes
  .filter((standard) => standard.suffix === null)
  .map((standard) => standard.name);

function readSuffix(lane: string, suffix: string): string {
  if (!suffixPattern.test(suffix)) {
    throw new Error(
      `rig.config.ts: lane "${lane}" has the suffix "${suffix}", which must be a dot and then lowercase letters, digits and dashes`,
    );
  }

  const directoryLane = directoryLaneNames.find((name) => suffix === `.${name}`);

  if (directoryLane !== undefined) {
    throw new Error(
      `rig.config.ts: lane "${lane}" has the suffix "${suffix}", which the ${directoryLane} lane reserves, because the lint rules key that lane by its name`,
    );
  }

  return suffix;
}

function readLimit(lane: string, limit: string): number {
  const limitMs = parseDuration(limit);

  if (limitMs === null) {
    throw new Error(
      `rig.config.ts: lane "${lane}" has the limit "${limit}", which is no duration such as '15s' or '1500ms'`,
    );
  }

  return limitMs;
}

const memoryPattern = /^[1-9]\d*[KMG]?$/u;

function readMemory(lane: string, memory: string | undefined): string | null {
  if (memory === undefined) {
    return null;
  }

  if (!memoryPattern.test(memory)) {
    throw new Error(
      `rig.config.ts: lane "${lane}" has the memory "${memory}", which is no budget such as '512M' or '8G'`,
    );
  }

  return memory;
}

const unitTestMemory = '100M';
const backstopTestMemory = '1G';
const sizePattern = /^(?<count>[1-9]\d*)(?<unit>[KMG]?)$/u;

const sizeUnitBytes = new Map([
  ['', 1],
  ['K', 1024],
  ['M', 1024 ** 2],
  ['G', 1024 ** 3],
]);

function readTestMemory(lane: string, testMemory: unknown): number {
  const defaultSize = lane === 'unit' ? unitTestMemory : backstopTestMemory;
  const size = testMemory === undefined ? defaultSize : testMemory;

  if (typeof size !== 'string') {
    throw new TypeError(
      `rig.config.ts: lane "${lane}" has a testMemory that is no string, such as '100M' or '1G'`,
    );
  }

  const parsed = sizePattern.exec(size);
  const count = parsed?.groups?.['count'];
  const unitBytes = sizeUnitBytes.get(parsed?.groups?.['unit'] ?? '');
  const bytes = count === undefined || unitBytes === undefined ? null : Number(count) * unitBytes;

  if (bytes === null || !Number.isSafeInteger(bytes)) {
    throw new Error(
      `rig.config.ts: lane "${lane}" has the testMemory "${size}", which is no size such as '100M' or '1G'`,
    );
  }

  return bytes;
}

function readModulePath(
  lane: string,
  field: 'start' | 'stop',
  path: string | undefined,
): string | null {
  if (path === undefined) {
    return null;
  }

  if (path === '' || path.startsWith('/')) {
    throw new Error(
      `rig.config.ts: lane "${lane}" has the ${field} "${path}", which must be a path relative to the repo root`,
    );
  }

  return path;
}

function resolveProjectLane(name: string, declaration: LaneDeclaration): ResolvedLane {
  if (declaration.limit === undefined) {
    throw new Error(`rig.config.ts: lane "${name}" needs a limit, such as '15s'`);
  }

  return {
    name,
    suffix: declaration.suffix === undefined ? `.${name}` : readSuffix(name, declaration.suffix),
    limitMs: readLimit(name, declaration.limit),
    parallel: 1,
    memory: readMemory(name, declaration.memory),
    testMemoryBytes: readTestMemory(name, declaration.testMemory),
    start: readModulePath(name, 'start', declaration.start),
    stop: readModulePath(name, 'stop', declaration.stop),
  };
}

function assertDistinctSuffixes(lanes: readonly ResolvedLane[]): void {
  const owners = new Map<string, string>();

  for (const lane of lanes) {
    if (lane.suffix === null) {
      continue;
    }

    const owner = owners.get(lane.suffix);

    if (owner !== undefined) {
      throw new Error(
        `rig.config.ts: lanes "${owner}" and "${lane.name}" both use the suffix "${lane.suffix}"`,
      );
    }

    owners.set(lane.suffix, lane.name);
  }
}

const programNamePattern = /^[a-z][a-z0-9-]*$/u;
const programPathFields = ['package', 'source', 'artifact'] as const;

function readProgram(name: string, program: ProgramDeclaration): ProgramDeclaration {
  if (!programNamePattern.test(name)) {
    throw new Error(
      `rig.config.ts: the program name "${name}" must be lowercase letters, digits and dashes, starting with a letter`,
    );
  }

  for (const field of programPathFields) {
    const path: unknown = program[field];

    if (typeof path !== 'string' || path === '') {
      throw new Error(`rig.config.ts: program "${name}" needs a ${field}, a non-empty path`);
    }

    if (path.startsWith('/') || path.split('/').includes('..')) {
      throw new Error(
        `rig.config.ts: program "${name}" has the ${field} "${path}", which must be a relative path with no ".." segment`,
      );
    }
  }

  const build: unknown = program.build;

  if (typeof build !== 'string' || build.trim() === '') {
    throw new Error(`rig.config.ts: program "${name}" needs a build, a shell command`);
  }

  return {
    package: program.package,
    source: program.source,
    build: program.build,
    artifact: program.artifact,
  };
}

function readIgnorePattern(pattern: unknown): string {
  const parsed = repoGlobSchema.safeParse(pattern);

  if (!parsed.success) {
    throw new Error(
      `rig.config.ts: the ignore pattern ${JSON.stringify(pattern)} must be a non-empty glob relative to the repo root, with no "." or ".." segment`,
    );
  }

  return parsed.data;
}

function readBunfig(bunfig: BunfigDeclaration): BunfigDeclaration {
  const parsed = bunfigDeclarationSchema.safeParse(bunfig);

  if (!parsed.success) {
    throw new Error(formatBunfigError(bunfig, parsed.error.issues.at(0)?.path ?? []));
  }

  return parsed.data;
}

function formatBunfigError(bunfig: BunfigDeclaration, issuePath: readonly PropertyKey[]): string {
  const [field, index] = issuePath;

  if (field === 'path') {
    return `rig.config.ts: the bunfig path ${JSON.stringify(bunfig.path)} must be a .toml file relative to the repo root, with no "." or ".." segment`;
  }

  if (typeof index === 'number') {
    return `rig.config.ts: the bunfig "${bunfig.path}" file glob ${JSON.stringify(bunfig.files[index])} must be a non-empty glob relative to the repo root, with no "." or ".." segment`;
  }

  return `rig.config.ts: the bunfig "${bunfig.path}" needs files, a list of globs`;
}

function readBenchLane(lane: string | undefined, lanes: readonly ResolvedLane[]): string | null {
  if (lane === undefined) {
    return null;
  }

  if (!lanes.some((candidate) => candidate.name === lane)) {
    throw new Error(`rig.config.ts: bench.lane "${lane}" names no lane`);
  }

  return lane;
}
