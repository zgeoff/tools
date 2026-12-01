import { dirname, extname, join, relative } from 'node:path';
import { readOptionalText } from '@zgeoff/std';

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
    js: new Bun.Transpiler({ loader: 'js' }),
    jsx: new Bun.Transpiler({ loader: 'jsx' }),
  };

  const perFile = await Promise.all(
    files.map(async (importer) => {
      // git lists a file that a sparse checkout or an unstaged deletion leaves off the disk.
      const text = await readOptionalText(join(repoRoot, importer));

      if (text === undefined) {
        return [];
      }

      const transpiler = transpilers[pickLoader(importer)];
      const folder = dirname(join(repoRoot, importer));

      return parseSpecifiers(text, transpiler).flatMap((specifier) => {
        const imported = resolveTrackedFile(specifier, folder, repoRoot, tracked);

        return imported === undefined ? [] : [{ importer, imported }];
      });
    }),
  );

  return perFile.flat();
}

function pickLoader(path: string): 'ts' | 'tsx' | 'js' | 'jsx' {
  const extension = extname(path);

  if (extension === '.tsx' || extension === '.jsx') {
    return extension === '.tsx' ? 'tsx' : 'jsx';
  }

  return /^\.[cm]?js$/u.test(extension) ? 'js' : 'ts';
}

const commentPattern = /\/\*[\s\S]*?\*\/|(?<![:'"`])\/\/[^\n]*/gu;

const fallbackImportPattern =
  /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"](?<specifier>[^'"]+)['"]/gu;

// The scanner refuses a file it would compile with a warning, such as a JSX key after a spread, so
// such a file falls back to a plain match of its import specifiers.
function parseSpecifiers(text: string, transpiler: Bun.Transpiler): string[] {
  try {
    return transpiler.scanImports(text).map((entry) => entry.path);
  } catch {
    return [...text.replaceAll(commentPattern, '').matchAll(fallbackImportPattern)].flatMap(
      (found) => (found.groups?.['specifier'] === undefined ? [] : [found.groups['specifier']]),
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

  // Bun keeps a query such as `?raw` on the path it resolves.
  const path = relative(repoRoot, resolved.replace(/\?.*$/u, ''));

  return tracked.has(path) ? path : undefined;
}
