import { isBuiltin } from 'node:module';
import { isRecord } from '../../../packages/std/src/guards/is-record.ts';
import { collectPackageImports } from '../collect-package-imports.ts';

export interface PackageSource {
  // The file's path from the package folder.
  readonly path: string;

  readonly text: string;
}

const runtimeFields = ['dependencies', 'peerDependencies', 'optionalDependencies'] as const;

// A consumer installs only the runtime fields, so a published source file that imports a package
// listed elsewhere, or nowhere, fails there. Each fault comes back as one line.
export function collectUndeclaredImports(
  manifest: unknown,
  sources: readonly PackageSource[],
): readonly string[] {
  if (!isRecord(manifest)) {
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

  return sources.flatMap((source) => {
    const imports = collectPackageImports(source.text, source.path);

    if (imports === null) {
      return [`${String(manifest['name'])}: ${source.path} does not parse`];
    }

    return imports
      .filter((name) => !declared.has(name) && !isBuiltin(name) && !/^(?:#|file:)/u.test(name))
      .map((name) => {
        const where =
          isRecord(devEntries) && Object.hasOwn(devEntries, name)
            ? 'only in devDependencies'
            : 'missing';

        return `${String(manifest['name'])}: ${source.path} imports ${name}, which is ${where}; move it to dependencies`;
      });
  });
}
