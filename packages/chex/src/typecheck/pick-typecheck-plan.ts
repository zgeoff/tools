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
  | { readonly kind: 'turbo'; readonly packages: readonly WorkspacePackage[] };

// The files the branch changes or deletes, or why chex cannot read them.
export type BranchFiles =
  | { readonly kind: 'read'; readonly files: readonly string[] }
  | { readonly kind: 'unread'; readonly reason: string };

export interface TypecheckPlanInput {
  readonly branchFiles: BranchFiles;

  // The repo's typecheck script, or null when package.json has none.
  readonly script: string | null;

  readonly scope: TypecheckScope;

  // The globalDependencies globs of the turbo config, relative to the repo root; empty without a
  // config, and null for a config chex cannot read, where any changed file could be one.
  readonly globalDependencies: readonly string[] | null;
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
  return match(input.branchFiles)
    .with({ kind: 'unread' }, (unread): TypecheckPlan => ({ kind: 'whole', reason: unread.reason }))
    .with({ kind: 'read' }, (read) => pickBranchPlan(input, read.files))
    .exhaustive();
}

function pickBranchPlan(
  input: Readonly<TypecheckPlanInput>,
  files: readonly string[],
): TypecheckPlan {
  if (input.globalDependencies === null) {
    return files.length === 0
      ? { kind: 'skip', reason: 'the branch changes no file' }
      : { kind: 'whole', reason: "chex cannot read the turbo config's globalDependencies" };
  }

  const globalDependencies = input.globalDependencies;
  const globalFiles = files.filter((file) => isGlobalDependency(file, globalDependencies));
  const typeFiles = files.filter((file) => isTypeFile(file));

  if (globalFiles.length === 0 && typeFiles.length === 0) {
    return { kind: 'skip', reason: 'the branch changes no file that a typecheck reads' };
  }

  return match(input.scope)
    .with({ kind: 'none' }, (scope): TypecheckPlan => ({ kind: 'whole', reason: scope.reason }))
    .with({ kind: 'turbo' }, (scope) => pickTurboPlan(input.script, scope, globalFiles, typeFiles))
    .exhaustive();
}

// turbo reads a leading ./ as the repo root, and a ! entry takes files back out, as in its docs.
function isGlobalDependency(file: string, globalDependencies: readonly string[]): boolean {
  const included = globalDependencies.filter((pattern) => !pattern.startsWith('!'));
  const excluded = globalDependencies.filter((pattern) => pattern.startsWith('!'));

  return (
    included.some((pattern) => toTurboGlob(pattern).match(file)) &&
    !excluded.some((pattern) => toTurboGlob(pattern.slice(1)).match(file))
  );
}

function toTurboGlob(pattern: string): InstanceType<typeof Bun.Glob> {
  return new Bun.Glob(pattern.replace(/^\.\//u, ''));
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

// sh splits words only on ASCII blanks, so a script with a character outside printable ASCII,
// such as a non-breaking space, runs whole rather than risk a filter in the wrong word.
const turboTypecheckPattern = /\bturbo run typecheck(?=$|[ \t\n;&|)])/gu;
const nonASCIIPattern = /[^\t\n\r -~]/u;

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
      reason: `the branch changes ${globalFile}, which the turbo config lists in globalDependencies`,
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

  if (script === null || turboCalls !== 1 || nonASCIIPattern.test(script)) {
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
