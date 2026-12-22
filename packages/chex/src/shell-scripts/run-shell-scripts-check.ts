import { join } from 'node:path';
import { readChexConfig } from '../config/read-chex-config.ts';
import { readTrackedPaths } from '../program/read-tracked-paths.ts';
import { probeScriptKind } from '../shell/probe-script-kind.ts';
import { readFileHead } from '../shell/read-file-head.ts';
import { findMember } from '../workflows/find-member.ts';
import { collectShellScriptFaults } from './collect-shell-script-faults.ts';
import { parseShellScriptsConfig } from './parse-shell-scripts-config.ts';
import type { ShellScript } from './types.ts';

export interface ShellScriptsCheckOptions {
  readonly readTrackedPaths: () => Promise<readonly string[]>;

  // Reads the start of a tracked file, by its path relative to the repo root.
  readonly readHead: (path: string) => string;

  // The default export of chex.config.ts at the repo root
  readonly readChexConfig: () => Promise<unknown>;

  readonly writeOutput: (text: string) => void;

  readonly writeError: (text: string) => void;
}

const shellScripts = { extensions: ['.sh'], interpreters: ['sh', 'bash', 'dash', 'ksh'] };
const batsSuites = { extensions: ['.bats'], interpreters: ['bats'] };

// Returns the exit code: 0 when the config allows every tracked shell script and each allowed path
// names one, 1 with a fault, and 2 when the check cannot run.
export async function runShellScriptsCheck(options: ShellScriptsCheckOptions): Promise<number> {
  let faults: string[];

  try {
    const chexConfig = await options.readChexConfig();

    const loaded = findMember(chexConfig, 'shellScripts');

    if (loaded === undefined) {
      throw new Error(
        'chex.config.ts has no shellScripts key; add one whose allowed object gives each shell script the repo keeps its reason',
      );
    }

    const parsed = parseShellScriptsConfig(loaded);

    if (parsed.kind === 'refused') {
      throw new Error(`cannot read shellScripts in chex.config.ts: ${parsed.reason}`);
    }

    const trackedPaths = await options.readTrackedPaths();

    const scripts = trackedPaths.flatMap((path): ShellScript[] => {
      let head: string | undefined;

      const readHead = () => {
        head ??= options.readHead(path);

        return head;
      };

      const isBats = probeScriptKind(path, readHead, batsSuites);

      return isBats || probeScriptKind(path, readHead, shellScripts) ? [{ path, isBats }] : [];
    });

    faults = collectShellScriptFaults(scripts, parsed.allowed);
  } catch (error) {
    options.writeError(
      `shell-scripts: ${error instanceof Error ? error.message : String(error)}\n`,
    );

    return 2;
  }

  for (const fault of faults) {
    options.writeOutput(`${fault}\n`);
  }

  return faults.length === 0 ? 0 : 1;
}

export function runShellScriptsCommand(): Promise<number> {
  const cwd = process.cwd();

  return runShellScriptsCheck({
    readTrackedPaths: () => readTrackedPaths(cwd, process.env),
    readHead: (path) => readFileHead(join(cwd, path)),
    readChexConfig: () => readChexConfig(cwd),
    writeOutput: (text) => {
      process.stdout.write(text);
    },
    writeError: (text) => {
      process.stderr.write(text);
    },
  });
}

if (import.meta.main) {
  process.exitCode = await runShellScriptsCommand();
}
