// Characters a shell expands, chains or redirects outside quotes.
const unquotedSyntax = /[$`&|;()<>*?[\]{}~!#\\]/u;

// Inside double quotes the shell still expands these.
const doubleQuotedSyntax = /[$`\\]/u;

// Splits the text of a script command into the words a shell passes on, understanding quotes.
// Returns null when the text holds anything a shell expands or chains, since the words are then
// not the text's own.
export function parseShellWords(text: string): string[] | null {
  const words: string[] = [];
  let current = '';
  let inWord = false;
  let quote: '"' | "'" | null = null;

  for (const char of text) {
    if (quote === null) {
      if (char === '"' || char === "'") {
        quote = char;
        inWord = true;
      } else if (/\s/u.test(char)) {
        if (inWord) {
          words.push(current);

          current = '';
          inWord = false;
        }
      } else if (unquotedSyntax.test(char)) {
        return null;
      } else {
        current += char;
        inWord = true;
      }
    } else if (char === quote) {
      quote = null;
    } else if (quote === '"' && doubleQuotedSyntax.test(char)) {
      return null;
    } else {
      current += char;
    }
  }

  if (quote !== null) {
    return null;
  }

  return inWord ? [...words, current] : words;
}
