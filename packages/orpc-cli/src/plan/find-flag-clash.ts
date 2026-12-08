import type { ArgSchema } from 'gunshi';
import { kebabnize } from 'gunshi/utils';
import { reservedFlags, reservedShortFlags } from '../constants.ts';

// What stops a command's flags from working beside each other and the flags every command takes,
// worded to follow the command's name.
export function findFlagClash(args: Readonly<Record<string, ArgSchema>>): string | undefined {
  const flags = Object.entries(args).filter(([, schema]) => schema.type !== 'positional');

  // gunshi takes a flag as its key is written, and the reader of the parsed flags looks for the
  // kebab form.
  const camelCase = flags.find(
    ([name, schema]) => kebabnize(name) !== name && schema.toKebab !== true,
  );

  if (camelCase !== undefined) {
    return `names the flag \`${camelCase[0]}\`: name it \`${kebabnize(camelCase[0])}\`, in kebab case.`;
  }

  // A positional's value sits under its name, where a reserved flag's value would replace it.
  const positional = Object.keys(args).find(
    (name) => args[name]?.type === 'positional' && reservedFlags.includes(name),
  );

  if (positional !== undefined) {
    return `names a positional \`${positional}\`, which the CLI reserves for the flag \`--${positional}\`.`;
  }

  const names = flags.map(([name]) => kebabnize(name));
  const reserved = names.find((name) => reservedFlags.includes(name));

  if (reserved !== undefined) {
    return `takes the flag \`--${reserved}\`, which the CLI reserves.`;
  }

  const negatedReserved = reservedFlags.find((name) => names.includes(`no-${name}`));

  if (negatedReserved !== undefined) {
    return `takes the flag \`--no-${negatedReserved}\`, the \`no-\` form of \`--${negatedReserved}\`, which the CLI reserves.`;
  }

  const sharedName = names.find((name, index) => names.indexOf(name) !== index);

  if (sharedName !== undefined) {
    return `takes the flag \`--${sharedName}\` twice.`;
  }

  const booleans = flags
    .filter(([, schema]) => schema.type === 'boolean')
    .map(([name]) => kebabnize(name));

  const negated = booleans.map((name) => `no-${name}`).find((name) => names.includes(name));

  if (negated !== undefined) {
    return `takes the flag \`--${negated}\`, which turns \`--${negated.slice('no-'.length)}\` off.`;
  }

  const shorts = flags.flatMap(([name, schema]) =>
    schema.short === undefined ? [] : [{ name: kebabnize(name), short: schema.short }],
  );

  const reservedShort = shorts.find((flag) => reservedShortFlags.includes(flag.short));

  if (reservedShort !== undefined) {
    return `gives \`--${reservedShort.name}\` the short flag \`-${reservedShort.short}\`, which the CLI reserves.`;
  }

  const sharedShort = shorts.find((flag, index) =>
    shorts.some((other, at) => at < index && other.short === flag.short),
  );

  const first = shorts.find((flag) => flag.short === sharedShort?.short);

  return sharedShort === undefined || first === undefined
    ? undefined
    : `gives \`--${first.name}\` and \`--${sharedShort.name}\` the short flag \`-${sharedShort.short}\`.`;
}
