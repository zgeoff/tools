import { isInside } from './is-inside.ts';
import type { NameException, NameLeak } from './types.ts';

// One fault per name of an exception that matches no name in the code.
export function collectStaleNameExceptions(
  leaks: readonly NameLeak[],
  exceptions: readonly NameException[],
): string[] {
  return exceptions.flatMap((exception) =>
    exception.names
      .filter(
        (name) => !leaks.some((leak) => leak.name === name && isInside(leak.file, exception.where)),
      )
      .map(
        (name) =>
          `the exception for ${name} in ${exception.where} matches nothing. ${exception.names.length === 1 ? 'Delete it.' : `Remove ${name} from its names.`}`,
      ),
  );
}
