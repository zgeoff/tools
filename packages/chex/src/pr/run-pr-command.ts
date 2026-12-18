import { collectCheckedShas } from '../pr-body/collect-checked-shas.ts';
import { collectPrBodyErrors } from '../pr-body/collect-pr-body-errors.ts';
import { readBranchFacts } from '../pr-body/read-branch-facts.ts';
import type { DocPathspecs } from '../pr-body/read-doc-pathspecs.ts';
import type { BranchFacts } from '../pr-body/types.ts';
import type { ProgramOptions, RunProgram } from '../program/run-program.ts';
import { readRepoSlug } from '../workflows/read-repo-slug.ts';
import { findPrNumber } from './find-pr-number.ts';
import { isForeignRepo } from './is-foreign-repo.ts';
import { isPrSubcommand } from './is-pr-subcommand.ts';
import { parsePrFlags } from './parse-pr-flags.ts';
import { planPrChecks } from './plan-pr-checks.ts';
import { readPrRange } from './read-pr-range.ts';
import { readPrTitleErrors } from './read-pr-title-errors.ts';
import { runGit } from './run-git.ts';
import type { BodySource, PrFlags } from './types.ts';

export interface PrCommandDeps {
  readonly cwd: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly runProgram: RunProgram;

  // Runs gh with its output on this process's own, and returns its exit code. It gives gh the
  // stdin bytes when it gets some, and this process's stdin when it gets none.
  readonly runGh: (args: readonly string[], stdin: Uint8Array | undefined) => Promise<number>;

  readonly readFile: (path: string) => string;
  readonly readStdin: () => Promise<Uint8Array>;
  readonly readPathspecs: () => DocPathspecs;
  readonly writeError: (text: string) => void;
}

export const prUsage = `usage: chex pr create --title <title> --body-file <path> [gh pr create flags...]
       chex pr edit [<number>] [--title <title>] [--body-file <path>] [gh pr edit flags...]`;

// Checks the PR's title and body, then runs the same gh command with the caller's arguments.
// Returns gh's exit code; 1 when a check finds a fault, and 2 for a request chex cannot read. A
// check that cannot run prints a notice and the command goes on to gh, because CI checks the PR too.
export async function runPrCommand(args: readonly string[], deps: PrCommandDeps): Promise<number> {
  const [subcommand, ...rest] = args;

  if (!isPrSubcommand(subcommand)) {
    deps.writeError(`chex: pr takes create or edit\n${prUsage}\n`);

    return 2;
  }

  const flags = parsePrFlags(subcommand, rest);

  if (flags.help) {
    return deps.runGh(['pr', subcommand, ...rest], undefined);
  }

  const plan = planPrChecks(flags);

  if (plan.kind === 'refused') {
    deps.writeError(
      `${plan.messages.map((message) => `chex: ${message}`).join('\n')}\n${prUsage}\n`,
    );

    return 2;
  }

  if (plan.title === undefined && plan.body === undefined) {
    return deps.runGh(['pr', subcommand, ...rest], undefined);
  }

  // Standard input reads once: the check and gh both get these bytes.
  const stdin = plan.body?.kind === 'stdin' ? await deps.readStdin() : undefined;
  const foreign = readForeignNotice(flags, deps);

  if (foreign !== undefined) {
    deps.writeError(`pr: ${foreign}\n`);

    return deps.runGh(['pr', subcommand, ...rest], stdin);
  }

  const prNumber = subcommand === 'edit' ? findPrNumber(flags.target) : undefined;

  const errors = [
    ...(plan.title === undefined ? [] : checkTitle(plan.title, prNumber, deps)),
    ...(plan.body === undefined ? [] : checkBody(plan.body, stdin, flags, deps)),
  ];

  if (errors.length > 0) {
    deps.writeError(`${errors.join('\n')}\n`);

    return 1;
  }

  return deps.runGh(['pr', subcommand, ...rest], stdin);
}

function readForeignNotice(flags: PrFlags, deps: PrCommandDeps): string | undefined {
  const repo = readTargetRepo(flags, deps.env);

  if (repo === undefined) {
    return undefined;
  }

  const originSlug = readRepoSlug(deps.runProgram, { cwd: deps.cwd, env: deps.env });

  return isForeignRepo(repo.value, originSlug)
    ? `the title and body checks skipped, because ${repo.source} ${repo.value} is not this checkout's origin, so its rules and commits do not apply; CI checks the PR`
    : undefined;
}

// The repo gh acts on when the caller names one: the URL of the PR that an edit names, then --repo,
// then the GH_REPO variable, in the order gh reads them.
function readTargetRepo(
  flags: PrFlags,
  env: PrCommandDeps['env'],
): { readonly source: string; readonly value: string } | undefined {
  const url = /^https?:\/\/(?<host>[^/]+)\/(?<slug>[^/]+\/[^/]+)\/pull\/\d+/u.exec(
    flags.target ?? '',
  );

  if (url?.groups !== undefined) {
    return { source: 'the PR URL names', value: `${url.groups['host']}/${url.groups['slug']}` };
  }

  if (flags.repo !== undefined) {
    return { source: '--repo', value: flags.repo };
  }

  const fromEnv = env['GH_REPO'];

  return fromEnv === undefined || fromEnv === ''
    ? undefined
    : { source: 'GH_REPO', value: fromEnv };
}

function checkTitle(title: string, prNumber: number | undefined, deps: PrCommandDeps): string[] {
  try {
    const verdict = readPrTitleErrors(title, prNumber, deps);

    if (verdict.kind === 'skipped') {
      deps.writeError(`pr: the title check skipped, because ${verdict.reason}; CI checks the PR\n`);

      return [];
    }

    return verdict.errors.map((error) => `pr-title: ${error}`);
  } catch (error) {
    deps.writeError(`pr: the title check skipped, because ${describe(error)}; CI checks the PR\n`);

    return [];
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function checkBody(
  source: BodySource,
  stdin: Uint8Array | undefined,
  flags: PrFlags,
  deps: PrCommandDeps,
): string[] {
  let body: string;

  try {
    body = readBody(source, stdin, deps);
  } catch (error) {
    deps.writeError(`pr: the body check skipped, because ${describe(error)}; CI checks the PR\n`);

    return [];
  }

  return collectPrBodyErrors(body, readFacts(body, flags, deps)).map(
    (error) => `pr-body: ${error}`,
  );
}

function readBody(source: BodySource, stdin: Uint8Array | undefined, deps: PrCommandDeps): string {
  if (source.kind === 'text') {
    return source.text;
  }

  return source.kind === 'file'
    ? deps.readFile(source.path)
    : new TextDecoder().decode(stdin ?? new Uint8Array());
}

// The checks of the sections that name commits and changed docs need the branch's git facts. When
// git cannot give them, the rest of the body checks still run.
function readFacts(body: string, flags: PrFlags, deps: PrCommandDeps): BranchFacts | undefined {
  const options: ProgramOptions & { readonly runProgram: RunProgram } = {
    cwd: deps.cwd,
    env: deps.env,
    runProgram: deps.runProgram,
  };

  try {
    const range = readPrRange({ ...options, flags });

    for (const notice of range.notices) {
      deps.writeError(`pr: ${notice}\n`);
    }

    // The doc pathspecs are relative to the folder git runs in, so run from the top of the repo.
    return readBranchFacts({
      ...options,
      cwd: runGit(options, ['rev-parse', '--show-toplevel']).trim(),
      pathspecs: deps.readPathspecs(),
      base: range.base,
      head: range.head,
      shas: collectCheckedShas(body),
    });
  } catch (error) {
    deps.writeError(
      `pr: the body checks that read git skipped, because ${describe(error)}; CI checks the PR\n`,
    );

    return undefined;
  }
}
