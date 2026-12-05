import { join } from 'node:path';
import { runProgram } from '../program/run-program.ts';
import type { OxcParserModule } from '../test-layout/oxc-parser-module.ts';
import { readOxcParser } from '../test-layout/read-oxc-parser.ts';
import { findMember } from '../workflows/find-member.ts';
import { buildNamesRule } from './build-names-rule.ts';
import { collectNameFaults } from './collect-name-faults.ts';
import { collectNameLeaks } from './collect-name-leaks.ts';
import { collectStaleNameExceptions } from './collect-stale-name-exceptions.ts';
import { collectStaleOwnedPaths } from './collect-stale-owned-paths.ts';
import { isInside } from './is-inside.ts';
import { parseNameLeaksConfig } from './parse-name-leaks-config.ts';
import { pickCheckedFiles } from './pick-checked-files.ts';

export interface NameLeaksCheckOptions {
  readonly readTrackedPaths: () => Promise<readonly string[]>;

  // Reads a tracked file by its path relative to the repo root.
  readonly readText: (path: string) => Promise<string>;

  // The default export of name-leaks.config.ts at the repo root
  readonly readConfig: () => Promise<unknown>;

  readonly readParser: () => Promise<OxcParserModule>;

  readonly writeOutput: (text: string) => void;

  readonly writeError: (text: string) => void;
}

const nameLeaksConfigPath = 'name-leaks.config.ts';

// Returns the exit code: 0 when no file names a banned name beyond the config's exceptions and
// owned paths and no entry of the config is stale, 1 with a fault, and 2 when the check cannot run.
export async function runNameLeaksCheck(options: NameLeaksCheckOptions): Promise<number> {
  let output: string[];

  try {
    const loaded = await options.readConfig();

    const parsed = parseNameLeaksConfig(loaded);

    if (parsed.kind === 'refused') {
      throw new Error(`cannot read ${nameLeaksConfigPath}: ${parsed.reason}`);
    }

    const config = parsed.config;
    const lists = { plainWords: config.plainWords, ignoredIdentifiers: config.ignoredIdentifiers };

    const trackedPaths = await options.readTrackedPaths();

    const files = pickCheckedFiles(trackedPaths, config.folders, config.skip);
    const empty = config.folders.find((folder) => !files.some((file) => isInside(file, folder)));

    if (empty !== undefined) {
      throw new Error(`the folder ${empty} holds no file the check reads; fix the path`);
    }

    const parser = await options.readParser();

    const sources = await Promise.all(
      files.map(async (path) => ({ path, text: await options.readText(path) })),
    );

    const leaks = collectNameLeaks(parser, sources, config.names, lists);
    const faults = collectNameFaults(leaks, config.exceptions, config.owned);

    output = [
      ...faults,
      ...collectStaleNameExceptions(leaks, config.exceptions),
      ...collectStaleOwnedPaths(leaks, config.owned, config.folders),
      ...(faults.length === 0 ? [] : [buildNamesRule(lists)]),
    ];
  } catch (error) {
    options.writeError(`name-leaks: ${error instanceof Error ? error.message : String(error)}\n`);

    return 2;
  }

  for (const line of output) {
    options.writeOutput(`${line}\n`);
  }

  return output.length === 0 ? 0 : 1;
}

export function runNameLeaksCommand(): Promise<number> {
  const cwd = process.cwd();

  return runNameLeaksCheck({
    readTrackedPaths: () => {
      const listing = runProgram(['git', 'ls-files', '-z'], { cwd, env: process.env });

      if (listing.exitCode !== 0) {
        return Promise.reject(new Error(`git ls-files failed: ${listing.stderr.trim()}`));
      }

      return Promise.resolve(listing.stdout.split('\0').filter((path) => path !== ''));
    },
    readText: (path) => Bun.file(join(cwd, path)).text(),
    readConfig: async () => {
      const path = join(cwd, nameLeaksConfigPath);

      if (!(await Bun.file(path).exists())) {
        throw new Error(`no ${nameLeaksConfigPath} at the repo root; add one to run the check`);
      }

      const loaded: unknown = await import(path);

      return findMember(loaded, 'default');
    },
    readParser: readOxcParser,
    writeOutput: (text) => {
      process.stdout.write(text);
    },
    writeError: (text) => {
      process.stderr.write(text);
    },
  });
}

if (import.meta.main) {
  process.exitCode = await runNameLeaksCommand();
}
