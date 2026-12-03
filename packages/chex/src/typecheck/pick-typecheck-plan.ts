import { basename } from 'node:path';
import { match } from 'ts-pattern';

export interface WorkspacePackage {
  readonly name: string;

  // Relative to the repo root, with no trailing slash.
  readonly path: string;
}

// How the repo could narrow its typecheck: through turbo, or not at all.
export type TypecheckScope =
  | { readonly kind: 'none'; readonly reason: string }
  | {
      readonly kind: 'turbo';
      readonly packages: readonly WorkspacePackage[];

      // turbo.json's globalDependencies globs, relative to the repo root.
      readonly globalDependencies: readonly string[];
    };

// The files the branch changes or deletes, or why chex cannot read them.
export type BranchFiles =
  | { readonly kind: 'read'; readonly files: readonly string[] }
  | { readonly kind: 'unread'; readonly reason: string };

export interface TypecheckPlanInput {
  readonly branchFiles: BranchFiles;

  // The repo's typecheck script, or null when package.json has none.
  readonly script: string | null;

  readonly scope: TypecheckScope;
}

export type TypecheckPlan =
  | { readonly kind: 'skip'; readonly reason: string }
  | { readonly kind: 'whole'; readonly reason: string }
  | {
      readonly kind: 'scoped';
      readonly packageNames: readonly string[];

      // The repo's typecheck script with a turbo filter for each package and its dependents.
      readonly command: string;
    };

// Never skips when it cannot tell: an unread branch, a repo it cannot narrow or a change that
// every package reads all run the whole typecheck.
export function pickTypecheckPlan(input: Readonly<TypecheckPlanInput>): TypecheckPlan {
  if (input.branchFiles.kind === 'unread') {
    return { kind: 'whole', reason: input.branchFiles.reason };
  }

  const globalDependencies = input.scope.kind === 'turbo' ? input.scope.globalDependencies : [];

  const globalFiles = input.branchFiles.files.filter((file) =>
    isGlobalDependency(file, globalDependencies),
  );

  const typeFiles = input.branchFiles.files.filter(isTypeFile);

  if (globalFiles.length === 0 && typeFiles.length === 0) {
    return { kind: 'skip', reason: 'the branch changes no file that a typecheck reads' };
  }

  return match(input.scope)
    .with({ kind: 'none' }, (scope): TypecheckPlan => ({ kind: 'whole', reason: scope.reason }))
    .with({ kind: 'turbo' }, (scope) => pickTurboPlan(input.script, scope, globalFiles, typeFiles))
    .exhaustive();
}

function isGlobalDependency(file: string, globalDependencies: readonly string[]): boolean {
  return globalDependencies.some(
    (pattern) => !pattern.startsWith('!') && new Bun.Glob(pattern).match(file),
  );
}

// A file that a typecheck can read: code, JSON such as a tsconfig or an imported file, or a
// lockfile, which decides the version of each package's types.
const typeFilePattern = /\.(?:[cm]?[jt]sx?|json[c5]?)$/u;

const lockfileNames = new Set([
  'bun.lock',
  'bun.lockb',
  'package-lock.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'yarn.lock',
]);

function isTypeFile(file: string): boolean {
  return typeFilePattern.test(file) || lockfileNames.has(basename(file));
}

const turboTypecheckPattern = /\bturbo run typecheck\b/gu;

function pickTurboPlan(
  script: string | null,
  scope: Extract<TypecheckScope, { kind: 'turbo' }>,
  globalFiles: readonly string[],
  typeFiles: readonly string[],
): TypecheckPlan {
  const [globalFile] = globalFiles;

  if (globalFile !== undefined) {
    return {
      kind: 'whole',
      reason: `the branch changes ${globalFile}, which turbo.json lists in globalDependencies`,
    };
  }

  const owners = typeFiles.map((file) => ({ file, owner: findOwner(file, scope.packages) }));
  const rootFile = owners.find((entry) => entry.owner === null);

  if (rootFile !== undefined) {
    return {
      kind: 'whole',
      reason: `the branch changes ${rootFile.file}, which no workspace package holds`,
    };
  }

  const turboCalls = script?.match(turboTypecheckPattern)?.length ?? 0;

  if (script === null || turboCalls !== 1) {
    return {
      kind: 'whole',
      reason: 'the typecheck script holds no single `turbo run typecheck` to narrow',
    };
  }

  const packageNames = [
    ...new Set(owners.flatMap((entry) => (entry.owner === null ? [] : [entry.owner.name]))),
  ].toSorted();

  const filters = packageNames.map((name) => `'--filter=...${name}'`).join(' ');

  return {
    kind: 'scoped',
    packageNames,
    command: script.replaceAll(turboTypecheckPattern, `turbo run typecheck ${filters}`),
  };
}

// The package with the longest path that holds the file, so a package nested in another owns its
// own files.
function findOwner(file: string, packages: readonly WorkspacePackage[]): WorkspacePackage | null {
  return packages
    .filter((candidate) => file.startsWith(`${candidate.path}/`))
    .reduce<WorkspacePackage | null>(
      (longest, candidate) =>
        longest === null || candidate.path.length > longest.path.length ? candidate : longest,
      null,
    );
}
