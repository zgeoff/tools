import { isInside } from './is-inside.ts';
import type { NameException, NameLeak } from './types.ts';

// One fault per name that no exception covers and that no owned path of that name covers. Each
// says what to do: move the code, mark the path as the name's own, or add an exception.
export function collectNameFaults(
  leaks: readonly NameLeak[],
  exceptions: readonly NameException[],
  owned: Readonly<Record<string, readonly string[]>>,
): string[] {
  return leaks
    .filter(
      (leak) =>
        !exceptions.some(
          (exception) =>
            exception.names.includes(leak.name) && isInside(leak.file, exception.where),
        ) && !isOwned(leak, owned),
    )
    .map(
      (leak) =>
        `${leak.file} names ${leak.name}, which nameLeaks in chex.config.ts bans in the folders it reads. Move the code to where ${leak.name} belongs; list the path under ${leak.name} in owned when the code is ${leak.name}'s own; or, when the word means something else here, add an exception with the reason.`,
    );
}

function isOwned(leak: NameLeak, owned: Readonly<Record<string, readonly string[]>>): boolean {
  const paths = Object.hasOwn(owned, leak.name) ? (owned[leak.name] ?? []) : [];

  return paths.some((path) => isInside(leak.file, path));
}
