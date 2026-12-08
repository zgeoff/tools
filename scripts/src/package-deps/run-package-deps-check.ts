import { join } from 'node:path';
import { isRecord } from '../../../packages/std/src/guards/is-record.ts';
import { collectUndeclaredImports } from './collect-undeclared-imports.ts';
import type { PackageSource } from './collect-undeclared-imports.ts';
import { isCheckedPackage } from './is-checked-package.ts';
import { pickPublishedSources } from './pick-published-sources.ts';

export interface PackageDepsCheckOptions {
  // Reads and parses a JSON file, by its path from the repo root.
  readonly readJSON: (path: string) => Promise<unknown>;

  // Lists the folders, from the repo root, that a workspaces pattern matches.
  readonly readMatchingFolders: (pattern: string) => Promise<readonly string[]>;

  // Reads the source files of a package folder that `pick` keeps, from the paths inside the folder.
  readonly readSources: (
    folder: string,
    pick: (paths: readonly string[]) => readonly string[],
  ) => Promise<readonly PackageSource[]>;

  readonly writeOutput: (text: string) => void;

  readonly writeError: (text: string) => void;
}

// Returns the exit code: 0 with no fault, 1 with a fault, 2 when a file cannot be read.
export async function runPackageDepsCheck(options: PackageDepsCheckOptions): Promise<number> {
  try {
    const root = await options.readJSON('package.json');

    const patterns = readWorkspacePatterns(root);

    const folderLists = await Promise.all(
      patterns.map((pattern) => options.readMatchingFolders(pattern)),
    );

    const faultLists = await Promise.all(
      folderLists.flat().map(async (folder) => {
        const manifest = await options.readJSON(join(folder, 'package.json'));

        if (!isCheckedPackage(manifest)) {
          return [];
        }

        const sources = await options.readSources(folder, (paths) =>
          pickPublishedSources(manifest, paths),
        );

        return collectUndeclaredImports(manifest, sources).map((fault) => `${fault} (${folder})`);
      }),
    );

    const faults = faultLists.flat();

    for (const fault of faults) {
      options.writeOutput(`package-deps: ${fault}\n`);
    }

    return faults.length === 0 ? 0 : 1;
  } catch (error) {
    options.writeError(`package-deps: ${error instanceof Error ? error.message : String(error)}\n`);

    return 2;
  }
}

function readWorkspacePatterns(root: unknown): readonly string[] {
  const workspaces = isRecord(root) ? root['workspaces'] : null;
  const patterns = isRecord(workspaces) ? workspaces['packages'] : workspaces;

  return Array.isArray(patterns)
    ? patterns.filter((pattern): pattern is string => typeof pattern === 'string')
    : [];
}

async function runCLI(): Promise<void> {
  process.exitCode = await runPackageDepsCheck({
    readJSON: (path) => Bun.file(path).json(),
    readMatchingFolders: async (pattern) => {
      const manifests = await Array.fromAsync(new Bun.Glob(`${pattern}/package.json`).scan('.'));

      return manifests.map((manifest) => join(manifest, '..')).toSorted();
    },
    readSources: async (folder, pick) => {
      const paths = await Array.fromAsync(new Bun.Glob('**/*').scan(folder));

      return Promise.all(
        pick(paths.filter((path) => !path.startsWith('node_modules/'))).map(async (path) => ({
          path,
          text: await Bun.file(join(folder, path)).text(),
        })),
      );
    },
    writeOutput: (text) => {
      process.stdout.write(text);
    },
    writeError: (text) => {
      process.stderr.write(text);
    },
  });
}

if (import.meta.main) {
  await runCLI();
}
