import { posix } from 'node:path';
import { isTestFile } from '../unit/is-test-file.ts';
import { parseTestArgs } from '../unit/parse-test-args.ts';

// A person sets this to run a folder, a lane or the whole suite on a machine where CI isn't set.
export const wideRunOverrideName = 'RIG_ALLOW_WIDE_RUN';

export interface WideRunRequest {
  readonly command: string;

  readonly args: readonly string[];

  readonly repoRoot: string;

  readonly environment: Readonly<Record<string, string | undefined>>;

  // The files git tracks, relative to the repo root; rig runs no other file.
  readonly trackedFiles: readonly string[];
}

// The options of `bun test` that take a value. Given without `=`, such an option takes the next
// argument, which can be the one test file, and leaves bun test to find every test.
const valueOptions = new Set([
  '-t',
  '--test-name-pattern',
  '--preload',
  '-r',
  '--rerun-each',
  '--seed',
  '--max-concurrency',
  '--path-ignore-patterns',
  '--coverage-reporter',
  '--coverage-dir',
  '--reporter',
  '--reporter-outfile',
  '-c',
  '--config',
  '--env-file',
  '--tsconfig-override',
  '--parallel',
  '--timings',
]);

// Outside CI a lane command runs only the test files it names, because a folder, a lane or the
// whole suite can outlast a small agent host and time out tests that the change never touched.
// Returns the message to print, or null when the run may go ahead.
export function pickWideRunRefusal(request: Readonly<WideRunRequest>): string | null {
  if (
    isSwitchedOn(request.environment['CI']) ||
    isSwitchedOn(request.environment[wideRunOverrideName])
  ) {
    return null;
  }

  const testArgs = parseTestArgs(request.args);
  const hasDetachedValue = testArgs.flags.some((flag) => valueOptions.has(flag));
  const paths = testArgs.paths;

  if (
    !hasDetachedValue &&
    paths.length > 0 &&
    paths.every((path) => isTrackedTestFile(path, request))
  ) {
    return null;
  }

  return formatWideRunMessage(['rig', request.command, ...request.args].join(' '));
}

function isSwitchedOn(value: string | undefined): boolean {
  return value !== undefined && value !== '' && value !== '0' && value !== 'false';
}

function isTrackedTestFile(path: string, request: Readonly<WideRunRequest>): boolean {
  const normalized = posix.relative(request.repoRoot, posix.resolve(request.repoRoot, path));

  if (normalized === '' || normalized.startsWith('../') || posix.isAbsolute(normalized)) {
    return false;
  }

  return isTestFile(normalized) && request.trackedFiles.includes(normalized);
}

function formatWideRunMessage(commandLine: string): string {
  return [
    `You may be running in a small sandbox. A run over a folder, a lane or the whole suite is slow there and can time out tests your change didn't break, so rig refused \`${commandLine}\`.`,
    "Instead, run `bun run test:related` for the tests your change reaches, or name the test files you're working on, after you `git add` a new one.",
    'CI runs the full suite on every push.',
    `If you mean to run it here, set ${wideRunOverrideName}=1.`,
    '',
  ].join('\n');
}
