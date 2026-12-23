import { isRecord } from '@zgeoff/std';

// The baseline's jobs run chex, the related tests through rig, and each job under diet's memory cap.
export const baselinePackages = ['@zgeoff/chex', '@zgeoff/rig', '@zgeoff/diet'] as const;
export const docsScript = 'chex prose length links readmes skill';

// A script that init writes for a tool the repo installs and has no script for. The lint starts with
// chex ci-only, so a whole-repo run happens only in CI and the push hook. The typecheck reads the
// whole repo in one compiler run, which is cheap enough to run by hand.
export const toolScripts = [
  { name: 'lint', tool: 'oxlint', body: 'chex ci-only lint -- oxlint' },
  { name: 'typecheck', tool: 'tsrs', body: 'tsrs --fast -p tsconfig.json --noEmit' },
] as const;

export type PackageOutcome =
  | { readonly kind: 'missing'; readonly packages: readonly string[] }
  | { readonly kind: 'unchanged' }
  | {
      readonly kind: 'changed';
      readonly text: string;

      // The names of the scripts it adds.
      readonly added: readonly string[];
    }
  | { readonly kind: 'refused'; readonly reason: string };

export function buildInitPackage(text: string): PackageOutcome {
  let parsed: unknown;

  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return {
      kind: 'refused',
      reason: `package.json is not JSON: ${error instanceof Error ? error.message : String(error)}`,
    };
  }

  if (!isRecord(parsed)) {
    return { kind: 'refused', reason: 'package.json is not a JSON object' };
  }

  const installed = new Set([
    ...listKeys(parsed['dependencies']),
    ...listKeys(parsed['devDependencies']),
  ]);

  const missing = baselinePackages.filter((name) => !installed.has(name));

  if (missing.length > 0) {
    return { kind: 'missing', packages: missing };
  }

  const scripts = parsed['scripts'] ?? {};

  if (!isRecord(scripts)) {
    return { kind: 'refused', reason: 'the scripts of package.json are not a JSON object' };
  }

  const added = {
    ...(scripts['check:docs'] === undefined ? { 'check:docs': docsScript } : {}),
    ...Object.fromEntries(
      toolScripts
        .filter((entry) => installed.has(entry.tool) && scripts[entry.name] === undefined)
        .map((entry) => [entry.name, entry.body]),
    ),
  };

  if (Object.keys(added).length === 0) {
    return { kind: 'unchanged' };
  }

  const edited = { ...parsed, scripts: { ...scripts, ...added } };

  return {
    kind: 'changed',
    text: `${JSON.stringify(edited, null, 2)}\n`,
    added: Object.keys(added),
  };
}

function listKeys(value: unknown): string[] {
  return isRecord(value) ? Object.keys(value) : [];
}
