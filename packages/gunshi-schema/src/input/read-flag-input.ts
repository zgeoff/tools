import type { FlagInput, GunshiFlags, ParsedFlags } from '../types.ts';
import { buildFlagInput } from './build-flag-input.ts';
import { buildFlagUsage } from './build-flag-usage.ts';
import { buildRawArgs } from './build-raw-args.ts';
import { collectFlagIssues } from './collect-flag-issues.ts';

interface FlagInputDependencies {
  readTextFile: (path: string) => Promise<string>;
}

export async function readFlagInput(
  flags: GunshiFlags,
  parsed: ParsedFlags,
  dependencies: FlagInputDependencies,
): Promise<FlagInput> {
  const issues = collectFlagIssues(flags, parsed);

  if (issues.length > 0) {
    return buildFlagUsage(issues, flags.fields);
  }

  const rawArgs = buildRawArgs(flags.args, parsed);

  if (rawArgs.kind === 'usage') {
    return rawArgs;
  }

  const fileTexts = new Map<string, string>();

  for (const field of flags.fields) {
    const path = field.fromFile ? rawArgs.raw[`${field.flag}-file`] : undefined;

    if (typeof path === 'string') {
      try {
        const text = await dependencies.readTextFile(path);

        fileTexts.set(field.flag, text);
      } catch {
        return buildFlagUsage(
          [{ flag: `${field.flag}-file`, message: `Can't read the file ${path}.` }],
          flags.fields,
        );
      }
    }
  }

  return buildFlagInput(flags, rawArgs.raw, fileTexts);
}
