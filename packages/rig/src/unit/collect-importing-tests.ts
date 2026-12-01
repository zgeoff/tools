import type { ImportEdge } from './read-import-edges.ts';
import type { RelatedTest } from './types.ts';

// The unit tests that import a helper, directly or through other files, nearest first, so a run
// cut to the cap keeps the tests that use the helper most directly.
export function collectImportingTests(
  helpers: readonly string[],
  edges: readonly ImportEdge[],
  unitTests: ReadonlySet<string>,
): RelatedTest[] {
  const importers = new Map<string, string[]>();

  for (const edge of edges) {
    importers.set(edge.imported, [...(importers.get(edge.imported) ?? []), edge.importer]);
  }

  const nearest = new Map<string, Extract<RelatedTest, { kind: 'importer' }>>();

  for (const helper of helpers) {
    const seen = new Set([helper]);

    let frontier = [helper];

    for (let depth = 1; frontier.length > 0; depth += 1) {
      const next = frontier
        .flatMap((file) => importers.get(file) ?? [])
        .filter((file) => !seen.has(file));

      for (const file of next) {
        seen.add(file);

        if (unitTests.has(file) && depth < (nearest.get(file)?.depth ?? Infinity)) {
          nearest.set(file, { kind: 'importer', test: file, helper, depth });
        }
      }

      frontier = [...new Set(next)];
    }
  }

  return [...nearest.values()].toSorted(
    (first, second) => first.depth - second.depth || first.test.localeCompare(second.test),
  );
}
