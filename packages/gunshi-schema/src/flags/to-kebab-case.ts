// The kebab case of a camel-case name, with an acronym as one word: `memberID` gives `member-id` and
// `memberIDs` gives `member-ids`. gunshi's own `kebabnize` splits an acronym into letters.
export function toKebabCase(name: string): string {
  return name
    .replaceAll(/(?<=[^A-Z])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])(?![A-Z]s(?![a-z]))/gv, '-')
    .toLowerCase();
}
