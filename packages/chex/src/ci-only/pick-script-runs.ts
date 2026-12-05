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

// Returns the runs of a command that the verdict allowed. A package filter goes to the command as
// it is, except for a program that checks its own folder: that one runs in the folder of each
// filtered package, without the filter, so it never runs on the whole repo.
export function pickScriptRuns(input: Readonly<ScriptRunsInput>): ScriptRun[] {
  const program = basename(input.command[0] ?? '');
  const parsed = parseFilterArgs(input.extraArgs);

  if (input.filterFolders.length === 0 || parsed === null || !folderPrograms.has(program)) {
    return [{ argv: input.command, cwd: undefined }];
  }

  const own = input.command.slice(0, input.command.length - input.extraArgs.length);

  return input.filterFolders.map((folder) => ({ argv: [...own, ...parsed.rest], cwd: folder }));
}
