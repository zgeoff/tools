import type { FieldFlag } from '@zgeoff/gunshi-schema';
import type { ArgSchema } from 'gunshi';
import { kebabnize } from 'gunshi/utils';
import type { PlannedCommand } from '../types.ts';

export function formatUsageLine<TClient>(name: string, command: PlannedCommand<TClient>): string {
  if (command.kind === 'extra') {
    return [name, ...command.words, ...formatExtraArgs(command.command.args)].join(' ');
  }

  // The words fill the positionals in the order of the args, which is the override's.
  const positionals = Object.keys(command.flags.args).flatMap((flag) =>
    command.flags.fields.filter((field) => field.positional && field.flag === flag),
  );

  const flags = command.flags.fields.filter((field) => !field.positional);

  return [
    name,
    ...command.words,
    ...positionals.map((field) => formatPositional(field)),
    ...flags.map((field) => formatFlag(field)),
    ...(command.inputKind === 'value' ? ['(--input <json> | --input-file <path>)'] : []),
  ].join(' ');
}

function formatExtraArgs(args: Readonly<Record<string, ArgSchema>>): string[] {
  const entries = Object.entries(args);

  const positionals = entries
    .filter(([, schema]) => schema.type === 'positional')
    .map(([name, schema]) => {
      const word = `<${name}>${schema.multiple === true ? '...' : ''}`;

      // gunshi requires a single positional unless told otherwise, and a list only when told to.
      const required =
        schema.multiple === true ? schema.required === true : schema.required !== false;

      return required ? word : `[${word}]`;
    });

  const flags = entries
    .filter(([, schema]) => schema.type !== 'positional')
    .map(([name, schema]) => {
      const flag = schema.toKebab === true ? kebabnize(name) : name;
      const value = schema.choices?.join('|') ?? schema.type;
      const text = schema.type === 'boolean' ? `--${flag}` : `--${flag} <${value}>`;
      const repeat = schema.multiple === true ? '...' : '';

      return `${schema.required === true ? text : `[${text}]`}${repeat}`;
    });

  return [...positionals, ...flags];
}

function formatPositional(field: FieldFlag): string {
  const word = `<${field.flag}>${field.repeated ? '...' : ''}`;

  return field.required ? word : `[${word}]`;
}

function formatFlag(field: FieldFlag): string {
  const forms =
    field.type === 'boolean'
      ? [`--${field.flag}`, `--no-${field.flag}`]
      : [
          `--${field.flag} <${formatValue(field)}>`,
          ...(field.fromFile ? [`--${field.flag}-file <path>`] : []),
        ];

  const text = forms.join(' | ');
  const grouped = forms.length > 1 ? `(${text})` : text;

  return `${field.required ? grouped : `[${text}]`}${field.repeated ? '...' : ''}`;
}

function formatValue(field: FieldFlag): string {
  const choices = field.choices ?? [];
  const isChoice = choices.length > 0 && choices.every((choice) => typeof choice === 'string');

  return field.type === 'string' && isChoice ? choices.join('|') : field.type;
}
