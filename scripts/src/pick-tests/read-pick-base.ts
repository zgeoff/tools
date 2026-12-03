import type { RunCommand } from '../ci/run-command.ts';

export type PickBase =
  | { readonly kind: 'base'; readonly sha: string }
  | { readonly kind: 'none'; readonly reason: string };

export interface PickBaseRequest {
  readonly repo: string;

  readonly sha: string;

  readonly checkout: string;

  readonly env: Readonly<Record<string, string | undefined>>;

  readonly runCommand: RunCommand;
}

// The base is the commit of the newest push run of Main on main that passed. A failed API call, a
// base from another repo and a base that is no ancestor of the commit all return no base.
export async function readPickBase(request: Readonly<PickBaseRequest>): Promise<PickBase> {
  const options = { cwd: request.checkout, env: request.env };

  const response = await request.runCommand(
    [
      'gh',
      'api',
      `/repos/${request.repo}/actions/workflows/main.yml/runs?branch=main&event=push&status=success&per_page=1`,
    ],
    options,
  );

  if (response.exitCode !== 0) {
    return { kind: 'none', reason: `the runs API failed: ${response.stderr.trim()}` };
  }

  const sha = findRunSha(response.stdout, request.repo);

  if (sha === null) {
    return { kind: 'none', reason: 'no push run of Main has passed on main' };
  }

  const ancestor = await request.runCommand(
    ['git', 'merge-base', '--is-ancestor', sha, request.sha],
    options,
  );

  if (ancestor.exitCode !== 0) {
    return { kind: 'none', reason: `the base ${sha} is not an ancestor of ${request.sha}` };
  }

  return { kind: 'base', sha };
}

function findRunSha(text: string, repo: string): string | null {
  let body: unknown;

  try {
    body = JSON.parse(text);
  } catch {
    return null;
  }

  const run = firstRun(body);

  if (run === null || run.repository?.toLowerCase() !== repo.toLowerCase()) {
    return null;
  }

  return run.sha;
}

function firstRun(body: unknown): { sha: string; repository: string | undefined } | null {
  if (typeof body !== 'object' || body === null || !('workflow_runs' in body)) {
    return null;
  }

  const runs = body.workflow_runs;

  if (!Array.isArray(runs) || runs.length === 0) {
    return null;
  }

  const run: unknown = runs[0];

  if (typeof run !== 'object' || run === null || !('head_sha' in run)) {
    return null;
  }

  const sha = run.head_sha;

  if (typeof sha !== 'string' || sha === '') {
    return null;
  }

  const repository = 'repository' in run ? run.repository : undefined;

  const fullName =
    typeof repository === 'object' && repository !== null && 'full_name' in repository
      ? repository.full_name
      : undefined;

  return { sha, repository: typeof fullName === 'string' ? fullName : undefined };
}
