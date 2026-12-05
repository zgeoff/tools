import { isRecord } from '../../../packages/std/src/guards/is-record.ts';

// A private package ships nowhere, and a build that bundles its imports, with `bun build` and no
// `--packages external` or `--external`, ships them inside its output, so neither needs a runtime entry.
export function isCheckedPackage(manifest: unknown): boolean {
  if (!isRecord(manifest) || manifest['private'] === true) {
    return false;
  }

  const scripts = manifest['scripts'];

  const builds = isRecord(scripts)
    ? Object.entries(scripts)
        .filter(([name, script]) => /^build(?::|$)/u.test(name) && typeof script === 'string')
        .map(([, script]) => String(script))
        .filter((script) => /(?:^|[\s&;|('"])bun\s+build\b/u.test(script))
    : [];

  return builds.every((script) => /--packages(?:=|\s+)external|--external\b/u.test(script));
}
