import { dirname, join, relative } from 'node:path';

// One import between two files that git tracks, both relative to the repo root.
export interface ImportEdge {
  readonly importer: string;

  readonly imported: string;
}

// Bun resolves each specifier as the test run would, through workspace links and package exports,
// so an import of another package's test-utils export reaches the file behind it. An import that
// resolves outside the tracked files, such as a package from the registry, makes no edge.
export async function readImportEdges(
  repoRoot: string,
  files: readonly string[],
): Promise<ImportEdge[]> {
  const tracked = new Set(files);

  const transpilers = {
    ts: new Bun.Transpiler({ loader: 'ts' }),
    tsx: new Bun.Transpiler({ loader: 'tsx' }),
  };

  const perFile = await Promise.all(
    files.map(async (importer) => {
      const text = await Bun.file(join(repoRoot, importer)).text();

      const transpiler = importer.endsWith('.tsx') ? transpilers.tsx : transpilers.ts;
      const folder = dirname(join(repoRoot, importer));

      return parseSpecifiers(text, transpiler).flatMap((specifier) => {
        const imported = resolveTrackedFile(specifier, folder, repoRoot, tracked);

        return imported === undefined ? [] : [{ importer, imported }];
      });
    }),
  );

  return perFile.flat();
}

const fallbackImportPattern =
  /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"](?<specifier>[^'"]+)['"]/gu;

// The scanner refuses a file it would compile with a warning, such as a JSX key after a spread, so
// such a file falls back to a plain match of its import specifiers.
function parseSpecifiers(text: string, transpiler: Bun.Transpiler): string[] {
  try {
    return transpiler.scanImports(text).map((entry) => entry.path);
  } catch {
    return [...text.matchAll(fallbackImportPattern)].flatMap((found) =>
      found.groups?.['specifier'] === undefined ? [] : [found.groups['specifier']],
    );
  }
}

function resolveTrackedFile(
  specifier: string,
  folder: string,
  repoRoot: string,
  tracked: ReadonlySet<string>,
): string | undefined {
  let resolved: string;

  try {
    resolved = Bun.resolveSync(specifier, folder);
  } catch {
    return undefined;
  }

  const path = relative(repoRoot, resolved);

  return tracked.has(path) ? path : undefined;
}
