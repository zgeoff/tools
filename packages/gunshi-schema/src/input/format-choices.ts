export function formatChoices(choices: readonly string[]): string {
  return choices
    .map((choice) =>
      /^[\w.\-]+$/v.test(choice)
        ? `\`${choice}\``
        : `\`'${choice.replaceAll("'", String.raw`'\''`)}'\``,
    )
    .join(', ');
}
