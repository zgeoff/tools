import { basename } from 'node:path';
import { parseFilterArgs } from './parse-filter-args.ts';

export interface ScriptRun {
  readonly argv: readonly string[];

  // The folder to run in, or undefined for the folder chex started in.
  readonly cwd: string | undefined;
}

export interface ScriptRunsInput {
  readonly command: readonly string[];
  readonly extraArgs: readonly string[];
  readonly filterFolders: readonly string[];
}

// These programs check the folder they run in and know no package filter.
const folderPrograms = new Set(['tsgo', 'tsc']);

// A program that checks its own folder and knows no filter never gets the filter. It runs in the
// folder of each filtered package, or once where chex started when no package matches.
export function pickScriptRuns(input: Readonly<ScriptRunsInput>): ScriptRun[] {
  const program = basename(input.command[0] ?? '');
  const parsed = parseFilterArgs(input.extraArgs);

  if (parsed === null || !folderPrograms.has(program)) {
    return [{ argv: input.command, cwd: undefined }];
  }

  const own = input.command.slice(0, input.command.length - input.extraArgs.length);
  const argv = [...own, ...parsed.rest];

  if (input.filterFolders.length === 0) {
    return [{ argv, cwd: undefined }];
  }

  return input.filterFolders.map((folder) => ({ argv, cwd: folder }));
}
