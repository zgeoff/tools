import type { GhPrCommand } from './types.ts';

// Whether the command is one the hook may refuse, which takes no file or git work to tell: a
// create, or an edit that sets a title or a body, in a folder the hook knows, and not a request for help.
export function isGateCandidate(command: GhPrCommand): boolean {
  return (
    command.folder !== null &&
    !command.asksHelp &&
    (command.subcommand === 'create' || command.setsText)
  );
}
