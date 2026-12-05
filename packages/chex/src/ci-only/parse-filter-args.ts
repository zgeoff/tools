export interface FilterArgs {
  // The value of each --filter or -F, in order.
  readonly filters: readonly string[];

  // The other arguments.
  readonly rest: readonly string[];
}

// Splits the package filters out of a typecheck's arguments. Returns null when a filter has no
// value.
export function parseFilterArgs(args: readonly string[]): FilterArgs | null {
  const filters: string[] = [];
  const rest: string[] = [];

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? '';
    const inline = arg.match(/^(?:--filter|-F)=(?<value>.*)$/u)?.groups?.['value'];

    if (inline !== undefined) {
      filters.push(inline);
    } else if (arg === '--filter' || arg === '-F') {
      const value = args[index + 1];

      if (value === undefined) {
        return null;
      }

      filters.push(value);

      index += 1;
    } else {
      rest.push(arg);
    }
  }

  return { filters, rest };
}
