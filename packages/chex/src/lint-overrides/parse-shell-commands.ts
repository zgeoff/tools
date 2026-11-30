// Splits a shell script into its commands, each as its words with the quotes taken off. An unquoted
// `&&`, `||`, `;`, `|`, `&`, a parenthesis or a line break ends a command.
export function parseShellCommands(script: string): string[][] {
  const commands: string[][] = [];
  let words: string[] = [];
  let word: string | null = null;
  let quote: string | null = null;

  const endWord = (): void => {
    if (word !== null) {
      words.push(word);

      word = null;
    }
  };

  const endCommand = (): void => {
    endWord();

    if (words.length > 0) {
      commands.push(words);

      words = [];
    }
  };

  for (let index = 0; index < script.length; index += 1) {
    const character = script.charAt(index);

    if (quote !== null) {
      if (character === quote) {
        quote = null;
      } else if (character === '\\' && quote === '"' && index + 1 < script.length) {
        index += 1;
        word = (word ?? '') + script.charAt(index);
      } else {
        word = (word ?? '') + character;
      }
    } else if (character === '"' || character === "'") {
      quote = character;
      word ??= '';
    } else if (character === '\\' && index + 1 < script.length) {
      index += 1;
      word = (word ?? '') + script.charAt(index);
    } else if (/\s/u.test(character) && character !== '\n') {
      endWord();
    } else if (/[\n;&|()]/u.test(character)) {
      endCommand();
    } else {
      word = (word ?? '') + character;
    }
  }

  endCommand();

  return commands;
}
