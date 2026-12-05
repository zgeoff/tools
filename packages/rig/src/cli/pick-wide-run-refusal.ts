import { posix } from 'node:path';
import { isTestFile } from '../unit/is-test-file.ts';
import { parseTestArgs } from '../unit/parse-test-args.ts';
import { isAgentHostRun, wideRunOverrideName } from './is-agent-host-run.ts';
import { valueOptions } from './join-value-options.ts';

export interface WideRunRequest {
  readonly command: string;

  readonly args: readonly string[];

  readonly repoRoot: string;

  readonly environment: Readonly<Record<string, string | undefined>>;

  // The files git tracks, relative to the repo root; rig runs no other file.
  readonly trackedFiles: readonly string[];
}

// Outside CI a lane command runs only the test files it names, because a folder, a lane or the
// whole suite can outlast a small agent host and time out tests that the change never touched.
// Returns the message to print, or null when the run may go ahead.
export function pickWideRunRefusal(request: Readonly<WideRunRequest>): string | null {
  if (!isAgentHostRun(request.environment)) {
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
    "Instead, run `bun run test:related` for the tests your change reaches, or name the test files you're working on, after you `git add` a new one. Run the tests of a file that match a name with `-t <name>` beside the file.",
    'CI runs the full suite on every push.',
    `If you mean to run it here, set ${wideRunOverrideName}=1.`,
    '',
  ].join('\n');
}
