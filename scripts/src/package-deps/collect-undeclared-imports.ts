import { isRecord } from '../../../packages/std/src/guards/is-record.ts';
import { collectPackageImports } from '../collect-package-imports.ts';

export interface PackageSource {
  // The file's path from the package folder.
  readonly path: string;

  readonly text: string;
}

const runtimeFields = ['dependencies', 'peerDependencies', 'optionalDependencies'] as const;

// A consumer installs only the runtime fields, so a published source file that imports a package
// listed elsewhere, or nowhere, fails there. A build that bundles its imports, with `bun build` and
// no `--packages external`, ships them inside its output and needs no runtime entry.
export function collectUndeclaredImports(
  manifest: unknown,
  sources: readonly PackageSource[],
): readonly string[] {
  if (!isRecord(manifest) || manifest['private'] === true || isBundled(manifest)) {
    return [];
  }

  const declared = new Set<unknown>([manifest['name']]);

  for (const field of runtimeFields) {
    const entries = manifest[field];

    if (isRecord(entries)) {
      for (const name of Object.keys(entries)) {
        declared.add(name);
      }
    }
  }

  const devEntries = manifest['devDependencies'];

  return sources.flatMap((source) =>
    (collectPackageImports(source.text, source.path) ?? [])
      .filter((name) => !declared.has(name))
      .map((name) => {
        const where =
          isRecord(devEntries) && name in devEntries ? 'only in devDependencies' : 'missing';

        return `${String(manifest['name'])}: ${source.path} imports ${name}, which is ${where}; move it to dependencies`;
      }),
  );
}

function isBundled(manifest: Record<string, unknown>): boolean {
  const scripts = manifest['scripts'];

  const build = isRecord(scripts)
    ? Object.values(scripts)
        .filter((script) => typeof script === 'string' && script.includes('bun build'))
        .join(' ')
    : '';

  return build !== '' && !build.includes('--packages external');
}
