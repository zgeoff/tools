import { getAsyncIteratorObjectSchemasDetails } from '@orpc/contract';
import { buildGunshiFlags } from '@zgeoff/gunshi-schema';
import { kebabnize } from 'gunshi/utils';
import type {
  CLIPlan,
  GeneratedCommand,
  PlanConfig,
  PlanOverride,
  PlannedCommand,
  PlannedExtraCommand,
  SkippedProcedure,
} from '../types.ts';
import { buildJSONSchema } from './build-json-schema.ts';
import { collectProcedures } from './collect-procedures.ts';
import type { ContractProcedure } from './collect-procedures.ts';
import { findDescription } from './find-description.ts';
import { findFlagClash } from './find-flag-clash.ts';
import { hasAmbiguousDate } from './has-ambiguous-date.ts';
import { pickInputKind } from './pick-input-kind.ts';

// Throws on a config that gives no working CLI, with the procedure or command and the clash.
export function buildCLIPlan<TClient>(config: PlanConfig<TClient>): CLIPlan<TClient> {
  const procedures = collectProcedures(config.contract);
  const overrides = config.overrides ?? {};

  const paths = new Set(procedures.map((entry) => entry.path.join('.')));

  if (paths.has('')) {
    throw new Error('The contract is one procedure, so it has no command words: pass a router.');
  }

  for (const path of Object.keys(overrides)) {
    if (!paths.has(path)) {
      throw new Error(`An override names \`${path}\`, and the contract has no such procedure.`);
    }
  }

  const skipped: SkippedProcedure[] = [];
  const generated: GeneratedCommand[] = [];

  for (const entry of procedures) {
    const path = entry.path.join('.');
    const override = overrides[path];
    const reason = pickSkipReason(path, override, isEventIterator(entry));

    if (reason === undefined) {
      generated.push(buildGeneratedCommand(entry, override));
    } else {
      skipped.push({ path, reason });
    }
  }

  const extra = Object.entries(config.extra ?? {}).map(
    ([key, command]): PlannedExtraCommand<TClient> => {
      const clash = findFlagClash(command.args);

      if (clash !== undefined) {
        throw new Error(`The extra command \`${key}\` ${clash}`);
      }

      return { kind: 'extra', words: key.split(' ').filter((word) => word !== ''), command };
    },
  );

  const commands = [...generated, ...extra];

  refuseSharedWords(commands);

  return { commands, skipped };
}

// Why the procedure gets no command, if it gets none. Throws on an override that asks both to
// hide the command and to shape it, and on one that shapes a command the procedure never gets.
function pickSkipReason(
  path: string,
  override: PlanOverride | undefined,
  isIterator: boolean,
): SkippedProcedure['reason'] | undefined {
  if (override?.hidden !== undefined) {
    if (override.hidden !== true) {
      throw new Error(
        `The override of \`${path}\` sets \`hidden\` to ${JSON.stringify(override.hidden)}: \`hidden\` takes only \`true\`.`,
      );
    }

    const field = Object.entries(override).find(
      ([key, value]) => key !== 'hidden' && value !== undefined,
    );

    if (field !== undefined) {
      throw new Error(
        `The override of \`${path}\` is hidden and sets \`${field[0]}\`: a hidden procedure gets no command, so its override takes no other field.`,
      );
    }

    return 'hidden';
  }

  if (!isIterator) {
    return undefined;
  }

  if (override !== undefined) {
    throw new Error(
      `An override names \`${path}\`, which gets no command: its output is an event iterator.`,
    );
  }

  return 'event-iterator';
}

function isEventIterator(entry: ContractProcedure): boolean {
  return getAsyncIteratorObjectSchemasDetails(entry.procedure['~orpc'].outputSchemas) !== undefined;
}

function buildGeneratedCommand(
  entry: ContractProcedure,
  override: PlanOverride | undefined,
): GeneratedCommand {
  const path = entry.path.join('.');
  const inputSchemas = entry.procedure['~orpc'].inputSchemas ?? [];
  const jsonSchema = inputSchemas.length === 0 ? undefined : buildInputSchema(entry);

  if (jsonSchema !== undefined && hasAmbiguousDate(jsonSchema)) {
    throw new Error(
      `The procedure \`${path}\` gives no command: its input takes a date inside a union, a pattern record or one of several joined schemas, where the CLI can't tell date text from other text. Give the date a field of its own, or hide the procedure with an override.`,
    );
  }

  const inputKind = pickInputKind(jsonSchema);
  const flagSchema = inputKind === 'object' ? jsonSchema : {};

  try {
    const flags = buildGunshiFlags(flagSchema, {
      ...(override?.positionals === undefined ? {} : { positionals: override.positionals }),
      flags: Object.fromEntries(
        Object.entries(override?.flags ?? {}).flatMap(([field, flag]) =>
          flag === undefined ? [] : [[field, flag]],
        ),
      ),
    });

    const clash = findFlagClash(flags.args);

    if (clash !== undefined) {
      throw new Error(`it ${clash}`);
    }

    return {
      kind: 'generated',
      words: pickCommandWords(entry.path, override?.command),
      path: entry.path,
      procedure: entry.procedure,
      description: findDescription(entry.procedure),
      inputKind,
      inputSchema: jsonSchema,
      flags,
      override,
    };
  } catch (error) {
    throw new Error(
      `The procedure \`${path}\` gives no command: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
}

function buildInputSchema(entry: ContractProcedure): Record<string, unknown> {
  try {
    return buildJSONSchema(entry.procedure['~orpc'].inputSchemas ?? [], 'input');
  } catch (error) {
    throw new Error(
      `The input of the procedure \`${entry.path.join('.')}\` has no JSON Schema form: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
}

const commandWord = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/v;

// The words of the override, or the router path with each segment in kebab case.
function pickCommandWords(
  path: readonly string[],
  command: readonly string[] | undefined,
): readonly string[] {
  if (command === undefined) {
    return path.map((segment) => kebabnize(segment));
  }

  if (command.length === 0) {
    throw new Error(
      'its `command` holds no word: give one or more kebab-case words, such as `["book", "lend-out"]`.',
    );
  }

  const bad = command.find((word) => !commandWord.test(word));

  if (bad !== undefined) {
    throw new Error(
      `its \`command\` holds the word \`${bad}\`, which is not kebab case: write lower-case letters, digits and single hyphens, starting with a letter.`,
    );
  }

  return command;
}

function refuseSharedWords<TClient>(commands: readonly PlannedCommand<TClient>[]): void {
  const named = commands.map((command) => ({
    words: command.words.join(' '),
    label:
      command.kind === 'extra'
        ? `the extra command \`${command.words.join(' ')}\``
        : `the procedure \`${command.path.join('.')}\``,
  }));

  for (const [index, command] of named.entries()) {
    if (command.words === '') {
      throw new Error('An extra command has no words: key it by its command words.');
    }

    const twin = named.find((other, at) => at > index && other.words === command.words);

    if (twin !== undefined) {
      throw new Error(
        `Two commands share the words \`${command.words}\`: ${command.label} and ${twin.label}.`,
      );
    }

    const child = named.find((other) => other.words.startsWith(`${command.words} `));

    if (child !== undefined) {
      throw new Error(
        `The word \`${command.words}\` is both a command and a group: ${command.label} takes it on its own, and ${child.label} sits inside it.`,
      );
    }
  }
}
