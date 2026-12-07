import type { FlagInput, GunshiFlags, ParsedFlags } from '../types.ts';
import { buildFlagInput } from './build-flag-input.ts';
import { buildRawArgs } from './build-raw-args.ts';
import { findFlagProblem } from './find-flag-problem.ts';

interface FlagInputDependencies {
  readTextFile: (path: string) => Promise<string>;
}

export async function readFlagInput(
  flags: GunshiFlags,
  parsed: ParsedFlags,
  dependencies: FlagInputDependencies,
): Promise<FlagInput> {
  const problem = findFlagProblem(flags, parsed);

  if (problem !== undefined) {
    return { kind: 'usage', message: problem };
  }

  if (parsed.validationError !== undefined) {
    return {
      kind: 'usage',
      message: parsed.validationError.errors.map((error: Error) => `${error.message}.`).join(' '),
    };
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
        return {
          kind: 'usage',
          message: `Can't read the file ${path}, given to --${field.flag}-file.`,
        };
      }
    }
  }

  return buildFlagInput(flags, rawArgs.raw, fileTexts);
}
