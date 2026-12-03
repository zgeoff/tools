import { findChexArgs } from '../../ci-plan/find-chex-args.ts';
import { parseChexArgs } from '../../cli/parse-chex-args.ts';
import { collectRunCommands } from '../collect-run-commands.ts';

// Whether a package script runs shared checks and nothing else. A script that adds a command of its
// own to a shared check leaves that command out of the checks that every run makes.
export function isSharedCheckScript(script: string | undefined): boolean {
  if (script === undefined) {
    return false;
  }

  const commands = collectRunCommands(script);

  return (
    commands.length > 0 &&
    commands.every((words) => {
      const args = findChexArgs(words.map((word) => word.text));

      return args !== undefined && parseChexArgs(args).kind === 'checks';
    })
  );
}
