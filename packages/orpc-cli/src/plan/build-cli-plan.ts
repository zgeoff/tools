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

  const skipped = procedures
    .filter((entry) => isEventIterator(entry))
    .map((entry): SkippedProcedure => ({ path: entry.path.join('.'), reason: 'event-iterator' }));

  for (const entry of skipped) {
    if (overrides[entry.path] !== undefined) {
      throw new Error(
        `An override names \`${entry.path}\`, which gets no command: its output is an event iterator.`,
      );
    }
  }

  const generated = procedures
    .filter((entry) => !isEventIterator(entry))
    .map((entry) => buildGeneratedCommand(entry, overrides[entry.path.join('.')]));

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
      words: entry.path.map((segment) => kebabnize(segment)),
      path: entry.path,
      procedure: entry.procedure,
      description: findDescription(entry.procedure),
      inputKind,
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
