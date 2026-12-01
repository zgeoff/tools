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

  readonly probeFile: (path: string) => boolean;
}

// Outside CI a lane command runs only the test files it names, because a folder, a lane or the
// whole suite can outlast a small agent host and time out tests that the change never touched.
// Returns the message to print, or null when the run may go ahead.
export function readWideRunRefusal(request: Readonly<WideRunRequest>): string | null {
  if (
    isSwitchedOn(request.environment['CI']) ||
    isSwitchedOn(request.environment[wideRunOverrideName])
  ) {
    return null;
  }

  const paths = parseTestArgs(request.args).paths;

  if (paths.length > 0 && paths.every((path) => probeNamedTestFile(path, request))) {
    return null;
  }

  return formatWideRunMessage(['rig', request.command, ...request.args].join(' '));
}

function isSwitchedOn(value: string | undefined): boolean {
  return value !== undefined && value !== '' && value !== '0' && value !== 'false';
}

function probeNamedTestFile(path: string, request: Readonly<WideRunRequest>): boolean {
  const normalized = posix.relative(request.repoRoot, posix.resolve(request.repoRoot, path));

  if (normalized === '' || normalized.startsWith('../') || posix.isAbsolute(normalized)) {
    return false;
  }

  return isTestFile(normalized) && request.probeFile(posix.join(request.repoRoot, normalized));
}

function formatWideRunMessage(commandLine: string): string {
  return [
    `You may be running in a small sandbox. A run over a folder, a lane or the whole suite is slow there and can time out tests your change didn't break, so rig refused \`${commandLine}\`.`,
    "Instead, run `bun run test:related` for the tests your change reaches, or name the test files you're working on.",
    'CI runs the full suite on every push.',
    `If you mean to run it here, set ${wideRunOverrideName}=1.`,
    '',
  ].join('\n');
}
