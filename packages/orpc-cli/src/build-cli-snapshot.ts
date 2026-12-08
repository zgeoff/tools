import type { AnyContractRouter } from '@orpc/contract';
import { isRecord } from '@zgeoff/std';
import { buildCLIPlan } from './plan/build-cli-plan.ts';
import { buildJSONSchema } from './plan/build-json-schema.ts';
import { formatUsageLine } from './plan/format-usage-line.ts';
import type { CLIConfig, GeneratedCommand, PlanConfig } from './types.ts';

// The shape of the CLI as sorted JSON that ends in a newline, with no help prose. Throws on a
// config that gives no working CLI.
export function buildCLISnapshot<TContract extends AnyContractRouter>(
  config: CLIConfig<TContract>,
): string {
  return buildPlanSnapshot(config);
}

function buildPlanSnapshot<TClient>(config: PlanConfig<TClient>): string {
  const plan = buildCLIPlan(config);

  const commands = Object.fromEntries(
    plan.commands.map((command) => {
      const usage = formatUsageLine(config.name, command);

      return [
        command.words.join(' '),
        command.kind === 'extra'
          ? { usage }
          : {
              usage,
              path: command.path.join('.'),
              flags: command.flags.fields,
              output: buildOutputSchema(command),
            },
      ];
    }),
  );

  const skipped = plan.skipped.toSorted((left, right) => (left.path < right.path ? -1 : 1));

  return `${JSON.stringify(toSortedKeys({ commands, skipped }), null, 2)}\n`;
}

function buildOutputSchema(command: GeneratedCommand): Record<string, unknown> | null {
  const schemas = command.procedure['~orpc'].outputSchemas ?? [];

  if (schemas.length === 0) {
    return null;
  }

  try {
    return buildJSONSchema(schemas, 'output');
  } catch (error) {
    throw new Error(
      `The output of the procedure \`${command.path.join('.')}\` has no JSON Schema form: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
}

function toSortedKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item: unknown) => toSortedKeys(item));
  }

  if (!isRecord(value)) {
    return value;
  }

  return Object.fromEntries(
    Object.keys(value)
      .toSorted()
      .map((key) => [key, toSortedKeys(value[key])]),
  );
}
