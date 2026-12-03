import { parseCIPlan } from '../ci-plan/parse-ci-plan.ts';
import { parsePackageScripts } from '../ci-plan/parse-package-scripts.ts';
import { hookFilePaths } from './constants.ts';
import type { HookFile, RepoMove, RepoState } from './types.ts';

interface RepoFiles {
  // Every tracked path.
  readonly tracked: ReadonlySet<string>;

  // The text of a tracked file at HEAD.
  readonly readText: (path: string) => string;
}

const settingsPath = '.github/ci.yml';

export function readRepoState(move: RepoMove, files: Readonly<RepoFiles>): RepoState {
  if (move === 'none') {
    return { move, repo: undefined, hooks: [] };
  }

  const settingsText = files.tracked.has(settingsPath) ? files.readText(settingsPath) : undefined;

  const packageText = files.tracked.has('package.json')
    ? files.readText('package.json')
    : undefined;

  const packageScripts = parsePackageScripts(packageText);
  const scripts = packageScripts.kind === 'read' ? packageScripts.scripts : undefined;

  return {
    move,
    repo: {
      move,
      plan:
        packageScripts.kind === 'invalid'
          ? { kind: 'invalid', errors: [packageScripts.message] }
          : parseCIPlan({ settingsText, packageScripts: scripts }),
      packageScripts: scripts,
      planLines: settingsText?.split('\n') ?? [],
    },
    hooks: hookFilePaths
      .filter((path) => files.tracked.has(path))
      .map((path) => readHook(path, files.readText(path))),
  };
}

function readHook(path: string, text: string): HookFile {
  let document: unknown;

  try {
    document = Bun.YAML.parse(text);
  } catch {
    document = undefined;
  }

  return { path, lines: text.split('\n'), document };
}
