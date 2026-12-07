import type { ArgSchema, Command, CommandContext } from 'gunshi';
import type { PlannedCommand } from '../types.ts';

type Args = Record<string, ArgSchema>;

export interface LeafCommand<TClient> {
  command: PlannedCommand<TClient>;
  description: string | undefined;
  args: Args;
  run: (context: CommandContext) => Promise<void>;
}

// The gunshi command tree: one group per shared leading word, and one command per leaf.
export function buildEntryCommand<TClient>(
  name: string,
  leaves: readonly LeafCommand<TClient>[],
  depth = 0,
): Command {
  const groups = Map.groupBy(leaves, (leaf) => leaf.command.words[depth] ?? '');

  const subCommands = Object.fromEntries(
    [...groups].map(([word, members]): [string, Command] => {
      const [leaf] = members;

      return leaf !== undefined && leaf.command.words.length === depth + 1
        ? [
            word,
            {
              name: word,
              ...(leaf.description === undefined ? {} : { description: leaf.description }),
              args: leaf.args,
              run: leaf.run,
            },
          ]
        : [word, buildEntryCommand(word, members, depth + 1)];
    }),
  );

  return { name, subCommands };
}
