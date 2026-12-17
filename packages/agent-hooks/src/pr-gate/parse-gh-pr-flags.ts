import type { ShellWord } from '../skill-gate/types.ts';
import type { GhRepoFlag } from './types.ts';

export interface GhPrFlags {
  readonly repo: GhRepoFlag;
  readonly setsText: boolean;
  readonly asksHelp: boolean;
}

// Reads the words after `gh pr create` or `gh pr edit`: whether they set a title or a body, and the
// repo they name, by --repo or by the URL of the PR that an edit names. A short flag reads as
// `-t x`, `-t=x` or `-tx`, and several short flags bundle as in `-dRowner/name`.
export function parseGhPrFlags(words: readonly ShellWord[]): GhPrFlags {
  let flagRepo: GhRepoFlag = { kind: 'none' };
  let urlRepo: GhRepoFlag = { kind: 'none' };
  let setsText = false;
  let asksHelp = false;
  let seenTarget = false;
  let index = 0;

  while (index < words.length) {
    const word = words[index];

    index += 1;

    if (word === undefined) {
      break;
    }

    if (word.text === '--') {
      const target = words[index];

      if (!seenTarget && target !== undefined) {
        urlRepo = pickUrlRepo(target);
      }

      break;
    }

    // The switches of gh pr create, d, e, f and w, can stand before the h in one word.
    asksHelp ||= word.text === '--help' || /^-[defw]*h/u.test(word.text);

    const flag = parseFlag(word.text);

    if (flag === 'positional') {
      if (!seenTarget) {
        urlRepo = pickUrlRepo(word);
      }

      seenTarget = true;
      continue;
    }

    if (flag === undefined) {
      continue;
    }

    const value =
      flag.inline === undefined ? words[index] : { text: flag.inline, literal: word.literal };

    index += flag.inline === undefined ? 1 : 0;
    setsText ||= flag.isText;

    if (flag.isRepo) {
      flagRepo =
        value === undefined || !value.literal
          ? { kind: 'unknown' }
          : { kind: 'named', repo: value.text };
    }
  }

  return { repo: urlRepo.kind === 'none' ? flagRepo : urlRepo, setsText, asksHelp };
}

// The repo that a PR URL names, such as the target of `gh pr edit https://github.com/o/r/pull/3`.
function pickUrlRepo(word: ShellWord): GhRepoFlag {
  const url = /^https?:\/\/(?<host>[^/]+)\/(?<slug>[^/]+\/[^/]+)\/pull\/\d+/u.exec(word.text);

  if (url?.groups === undefined) {
    return { kind: 'none' };
  }

  return word.literal
    ? { kind: 'named', repo: `${url.groups['host']}/${url.groups['slug']}` }
    : { kind: 'unknown' };
}

const textFlags: ReadonlySet<string> = new Set(['--title', '--body', '--body-file']);

// Every flag of gh pr create and gh pr edit whose value is the next word, so that a value is never
// read as a flag.
const valueFlags: ReadonlySet<string> = new Set([
  ...textFlags,
  '--add-assignee',
  '--add-label',
  '--add-project',
  '--add-reviewer',
  '--assignee',
  '--attach',
  '--base',
  '--head',
  '--label',
  '--milestone',
  '--project',
  '--recover',
  '--remove-assignee',
  '--remove-label',
  '--remove-project',
  '--remove-reviewer',
  '--repo',
  '--reviewer',
  '--template',
]);

interface FlagRead {
  readonly isText: boolean;
  readonly isRepo: boolean;

  // The value written in the same word, as in `--repo=owner/name`.
  readonly inline: string | undefined;
}

// Returns 'positional' for a word that is no flag, and undefined for a flag that takes no value.
function parseFlag(text: string): FlagRead | 'positional' | undefined {
  if (text.startsWith('--')) {
    const equals = text.indexOf('=');
    const name = equals === -1 ? text : text.slice(0, equals);

    return valueFlags.has(name)
      ? {
          isText: textFlags.has(name),
          isRepo: name === '--repo',
          inline: equals === -1 ? undefined : text.slice(equals + 1),
        }
      : undefined;
  }

  if (text.startsWith('-') && text.length > 1) {
    return parseShortBundle(text);
  }

  return 'positional';
}

const textShorts = 'tbF';
const valueShorts = `${textShorts}aBHlmpRrT`;

// A bundle such as `-dRowner/name` runs its switches until the first letter that takes a value,
// which takes the rest of the word, or the next word when nothing follows it.
function parseShortBundle(text: string): FlagRead | undefined {
  for (let position = 1; position < text.length; position += 1) {
    const letter = text.charAt(position);

    if (valueShorts.includes(letter)) {
      const rest = text.slice(position + 1);

      return {
        isText: textShorts.includes(letter),
        isRepo: letter === 'R',
        inline: rest === '' ? undefined : rest.replace(/^=/u, ''),
      };
    }

    if (text.charAt(position + 1) === '=') {
      return undefined;
    }
  }

  return undefined;
}
