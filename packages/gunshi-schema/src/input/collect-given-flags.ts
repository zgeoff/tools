import type { ArgToken } from 'gunshi';
import { kebabnize } from 'gunshi/utils';
import type { GunshiArgs } from '../types.ts';

export interface GivenFlag {
  // The flag's key in the args.
  name: string;

  // The flag as the caller typed it, such as `--no-dry-run` or `-r`.
  rawName: string;

  // Where the flag's value sits: joined to it, as in `--shelf=a`, `-s=a` and `-sa`, in the next
  // word, or nowhere.
  value: 'joined' | 'next' | 'none';
}

// Each use of a declared flag before `--`, in the order typed. The parser splits `-sa` into one
// token per letter, all at one index: the letters after a short flag that takes a value are its
// value, so they count as no flags.
export function collectGivenFlags(
  tokens: readonly ArgToken[],
  args: GunshiArgs,
): readonly GivenFlag[] {
  const names = new Map(
    Object.entries(args).flatMap(([name, schema]) => {
      if (schema.type === 'positional') {
        return [];
      }

      const negated = schema.type === 'boolean' ? [`--no-${kebabnize(name)}`] : [];
      const short = schema.short === undefined ? [] : [`-${schema.short}`];

      return [`--${kebabnize(name)}`, ...negated, ...short].map(
        (rawName) => [rawName, name] as const,
      );
    }),
  );

  const terminator = tokens.findIndex((token) => token.kind === 'option-terminator');
  const beforeTerminator = terminator === -1 ? tokens : tokens.slice(0, terminator);

  const valueIndexes = new Set<number>();

  return beforeTerminator.flatMap((token, position) => {
    const name = names.get(token.rawName ?? '');

    if (token.kind !== 'option' || name === undefined || valueIndexes.has(token.index)) {
      return [];
    }

    const next = beforeTerminator[position + 1];
    const isBoolean = args[name]?.type === 'boolean';

    // `--shelf=a` holds its value. `-s=a` puts it in a token with no name at the same index, and
    // `-sa` in a token per letter there, which only a flag that takes a value reads as one.
    const isJoined =
      token.value !== undefined ||
      (next?.index === token.index && (next.name === undefined || !isBoolean));

    if (isJoined && !isBoolean) {
      valueIndexes.add(token.index);
    }

    const value = next?.kind === 'positional' ? 'next' : 'none';

    return [{ name, rawName: token.rawName ?? '', value: isJoined ? 'joined' : value }];
  });
}
