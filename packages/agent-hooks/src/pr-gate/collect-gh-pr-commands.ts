import { resolve } from 'node:path';
import type { ShellCommand, ShellWord } from '../skill-gate/types.ts';
import { parseGhPrFlags } from './parse-gh-pr-flags.ts';
import type { GhPrCommand, GhRepoFlag } from './types.ts';

// Lists each `gh pr create` and `gh pr edit` in the command, in order, with the folder it runs in.
// A literal `cd path` moves the folder for the commands after it, within its subshell; any other
// `cd` leaves the folder unknown.
export function collectGhPrCommands(
  commands: readonly ShellCommand[],
  startFolder: string,
): GhPrCommand[] {
  const found: GhPrCommand[] = [];
  const outer: (string | null)[] = [];
  let folder: string | null = startFolder;

  for (const command of commands) {
    for (let level = 0; level < command.enters; level += 1) {
      outer.push(folder);
    }

    const words = skipAssignments(command.words);
    const [program, first, second] = words;

    if (program?.text === 'cd') {
      folder = pickCdFolder(folder, words);
    } else if (
      program?.text === 'gh' &&
      first?.text === 'pr' &&
      (second?.text === 'create' || second?.text === 'edit')
    ) {
      const flags = parseGhPrFlags(words.slice(3));

      found.push({
        subcommand: second.text,
        folder: isAfterFailedCd(command) ? null : folder,
        ...flags,
        repo: flags.repo.kind === 'none' ? pickAssignedRepo(command.words) : flags.repo,
      });
    }

    for (let level = 0; level < command.leaves; level += 1) {
      folder = outer.pop() ?? folder;
    }
  }

  return found;
}

// `GH_TOKEN=x gh pr create` runs gh with a variable set.
function skipAssignments(words: readonly ShellWord[]): readonly ShellWord[] {
  const start = words.findIndex((word) => !/^[A-Za-z_]\w*=/u.test(word.text));

  return start === -1 ? [] : words.slice(start);
}

function pickCdFolder(folder: string | null, words: readonly ShellWord[]): string | null {
  const [, target] = words;

  if (folder === null || words.length !== 2 || target === undefined || !target.literal) {
    return null;
  }

  return target.text === '-' ? null : resolve(folder, target.text);
}

// `cd path || gh pr create` runs gh in the first folder when the cd fails, so the folder is unknown.
function isAfterFailedCd(command: ShellCommand): boolean {
  return (
    command.guard?.viaOr === true &&
    command.guard.before.some((words) => skipAssignments(words)[0]?.text === 'cd')
  );
}

// `GH_REPO=owner/name gh pr create` names the repo as -R does.
function pickAssignedRepo(words: readonly ShellWord[]): GhRepoFlag {
  const assignment = words
    .slice(0, words.length - skipAssignments(words).length)
    .findLast((word) => word.text.startsWith('GH_REPO='));

  if (assignment === undefined) {
    return { kind: 'none' };
  }

  const value = assignment.text.slice('GH_REPO='.length);

  return assignment.literal && value !== '' ? { kind: 'named', repo: value } : { kind: 'unknown' };
}
