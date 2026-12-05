import type { WordLists } from './types.ts';

// The matching rule that each leak's fault points to, with the config's own word lists in it
export function buildNamesRule(lists: WordLists): string {
  const plainWords =
    lists.plainWords.length === 0
      ? ''
      : ` unless the name is one of the plain words ${formatWords(lists.plainWords)},`;

  const ignored =
    lists.ignoredIdentifiers.length === 0
      ? ''
      : `, the ignored identifiers ${formatWords(lists.ignoredIdentifiers)}`;

  return `The check parses each file with oxc-parser, and reads the identifiers and the string and template literals of its syntax tree. A name is found in a string literal, or in the text of a template literal, that equals the name, ignoring case, \`_\` and \`-\`. It is found in an identifier that equals the name alone,${plainWords} and in an identifier of 2 or more words whose leading words are the name, such as \`kettleLid\` for kettle, even inside a template substitution. A name in a later word, such as \`readKettle\`, is not found. A string that is the left operand of \`in\` or the key of an indexed access${ignored}, regex literals and JSX text are not hits. Comments, test files and test utilities are not read. A path listed under a name in owned may hold that name, and covers no other name.`;
}

function formatWords(words: readonly string[]): string {
  return words.map((word) => `\`${word}\``).join(', ');
}
