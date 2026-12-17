import type { BodySource, PrFlags, PrSubcommand } from './types.ts';

// Every long flag of gh pr create and gh pr edit that takes a value, so that a value is never read
// as a flag or as the PR an edit names.
const valueFlags: ReadonlySet<string> = new Set([
  'add-assignee',
  'add-label',
  'add-project',
  'add-reviewer',
  'assignee',
  'attach',
  'base',
  'body',
  'body-file',
  'head',
  'label',
  'milestone',
  'project',
  'recover',
  'remove-assignee',
  'remove-label',
  'remove-project',
  'remove-reviewer',
  'repo',
  'reviewer',
  'template',
  'title',
]);

// The flags that leave the title or body out of what chex can read.
const textlessFlags: ReadonlySet<string> = new Set([
  'fill',
  'fill-first',
  'fill-verbose',
  'web',
  'editor',
  'template',
  'recover',
]);

const createShorts: ReadonlyMap<string, string> = new Map([
  ['h', 'help'],
  ['a', 'assignee'],
  ['B', 'base'],
  ['b', 'body'],
  ['d', 'draft'],
  ['e', 'editor'],
  ['F', 'body-file'],
  ['f', 'fill'],
  ['H', 'head'],
  ['l', 'label'],
  ['m', 'milestone'],
  ['p', 'project'],
  ['R', 'repo'],
  ['r', 'reviewer'],
  ['T', 'template'],
  ['t', 'title'],
  ['w', 'web'],
]);

const editShorts: ReadonlyMap<string, string> = new Map([
  ['h', 'help'],
  ['B', 'base'],
  ['b', 'body'],
  ['F', 'body-file'],
  ['m', 'milestone'],
  ['R', 'repo'],
  ['t', 'title'],
]);

// Reads the flags that chex checks, in the long, short and `=` forms that gh takes. A later flag
// replaces an earlier one, as in gh.
export function parsePrFlags(subcommand: PrSubcommand, args: readonly string[]): PrFlags {
  const shorts = subcommand === 'create' ? createShorts : editShorts;

  const values = new Map<string, string>();
  const flagsOn = new Set<string>();

  let target: string | undefined;
  let index = 0;

  const collectValue = (name: string, value: string | undefined): void => {
    flagsOn.add(name);

    if (value !== undefined) {
      values.set(name, value);
    }
  };

  const collectSwitch = (name: string, isOn: boolean): void => {
    if (isOn) {
      flagsOn.add(name);
    } else {
      flagsOn.delete(name);
    }
  };

  while (index < args.length) {
    const word = args[index] ?? '';

    index += 1;

    if (word === '--') {
      target ??= args[index];
      break;
    }

    if (word.startsWith('--')) {
      const equals = word.indexOf('=');
      const name = equals === -1 ? word.slice(2) : word.slice(2, equals);

      if (valueFlags.has(name)) {
        const inline = equals === -1 ? undefined : word.slice(equals + 1);

        collectValue(name, inline ?? args[index]);

        index += inline === undefined ? 1 : 0;
      } else {
        collectSwitch(name, equals === -1 || !isFalse(word.slice(equals + 1)));
      }
    } else if (word.startsWith('-') && word.length > 1) {
      index += collectShortBundle(word, args[index], { shorts, collectValue, collectSwitch });
    } else {
      target ??= word;
    }
  }

  return {
    subcommand,
    help: flagsOn.has('help'),
    title: values.get('title'),
    body: pickBody(values.get('body'), values.get('body-file')),
    base: values.get('base'),
    head: values.get('head'),
    repo: values.get('repo'),
    target,
    textless: subcommand === 'create' ? [...flagsOn].filter((name) => textlessFlags.has(name)) : [],
  };
}

function isFalse(value: string): boolean {
  return ['0', 'f', 'F', 'false', 'False', 'FALSE'].includes(value);
}

interface FlagCollectors {
  readonly shorts: ReadonlyMap<string, string>;
  readonly collectValue: (name: string, value: string | undefined) => void;
  readonly collectSwitch: (name: string, isOn: boolean) => void;
}

// Reads `-fw`, `-t title`, `-t=title` and `-ttitle`. Returns how many words after the bundle it
// consumed as a value.
function collectShortBundle(
  word: string,
  next: string | undefined,
  collectors: FlagCollectors,
): number {
  for (let position = 1; position < word.length; position += 1) {
    const name = collectors.shorts.get(word.charAt(position)) ?? '';
    const rest = word.slice(position + 1);

    if (valueFlags.has(name)) {
      const value = rest === '' ? next : rest.replace(/^=/u, '');

      collectors.collectValue(name, value);

      return rest === '' ? 1 : 0;
    }

    // A switch takes `=false` to turn itself off, as in `-d=false`.
    if (rest.startsWith('=')) {
      collectors.collectSwitch(name, !isFalse(rest.slice(1)));

      return 0;
    }

    collectors.collectSwitch(name, true);
  }

  return 0;
}

const stdinPaths: ReadonlySet<string> = new Set([
  '-',
  '/dev/stdin',
  '/dev/fd/0',
  '/proc/self/fd/0',
]);

// gh reads the body file when it gets both a body file and a body, whatever their order, and counts
// an empty path as no file. A body file that names standard input reads the same bytes as `-`, once.
function pickBody(text: string | undefined, file: string | undefined): BodySource | undefined {
  if (file !== undefined && file !== '') {
    return stdinPaths.has(file) ? { kind: 'stdin' } : { kind: 'file', path: file };
  }

  return text === undefined ? undefined : { kind: 'text', text };
}
