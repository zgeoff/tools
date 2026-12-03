import { writeStepOutputs } from '../../../packages/chex/src/output/write-step-outputs.ts';
import { isRecord } from '../../../packages/std/src/guards/is-record.ts';
import { nodeFileSystem } from '../ci/node-file-system.ts';
import { runCommand } from '../ci/run-command.ts';

const runScriptPath = 'scripts/src/repo-sync/run-central-sync.ts';

// The newest of the commits that holds the sync script, which a commit from before the central
// sync lacks. The commits come newest first.
export function pickCentralSyncCommit(
  commits: readonly string[],
  withScript: ReadonlySet<string>,
): string | null {
  return commits.find((commit) => withScript.has(commit)) ?? null;
}

// The commits of the runs that count as passed, newest first. A run counts when its workflow is
// Main, its event is push, its branch is main, its repository is this one and its conclusion is
// success. The file uses no package, since its step runs before an install.
export function collectPassedCommits(runs: readonly unknown[], repo: string): string[] {
  return runs.flatMap((run) =>
    isPassedMainRun(run, repo) && typeof run['head_sha'] === 'string' ? [run['head_sha']] : [],
  );
}

function isPassedMainRun(run: unknown, repo: string): run is Record<string, unknown> {
  if (!isRecord(run)) {
    return false;
  }

  const headRepository = run['head_repository'];

  return (
    run['name'] === 'Main' &&
    run['event'] === 'push' &&
    run['head_branch'] === 'main' &&
    run['conclusion'] === 'success' &&
    isRecord(headRepository) &&
    headRepository['full_name'] === repo
  );
}

export interface CentralSyncCommitOptions {
  // The owner and name of this repository.
  readonly repo: string;

  readonly token: string;
  readonly outputPath: string;
  readonly fetch: typeof fetch;

  // Whether the commit holds the sync script, which a commit from before the central sync lacks.
  readonly probeRunScript: (commit: string) => Promise<boolean>;
  readonly appendText: (path: string, text: string) => Promise<void>;
  readonly writeOutput: (text: string) => void;
}

const pageSize = 100;

// GitHub lists at most 1000 runs of one query, so ten pages.
const pagesPerQuery = 10;

// The newest commit of a passed Main push run that holds the sync script. A long red streak does
// not hide an older green commit: past GitHub's 1000 runs per query, the next query asks for runs
// created at or before the oldest one read, and a query with no unseen run throws.
export async function readCentralSyncCommit(
  options: Readonly<CentralSyncCommitOptions>,
): Promise<string | null> {
  const seenIDs = new Set<unknown>();

  let createdAtOrBefore: string | null = null;

  for (;;) {
    let oldestCreatedAt: string | null = null;
    let newRunCount = 0;

    for (let page = 1; page <= pagesPerQuery; page += 1) {
      const runs = await readRunsPage(options, { page, createdAtOrBefore });

      if (runs.length === 0) {
        return null;
      }

      const newRuns = runs.filter((run) => isRecord(run) && !seenIDs.has(run['id']));

      for (const run of newRuns) {
        if (isRecord(run)) {
          seenIDs.add(run['id']);
        }
      }

      newRunCount += newRuns.length;

      const lastRun = runs.at(-1);

      if (isRecord(lastRun) && typeof lastRun['created_at'] === 'string') {
        oldestCreatedAt = lastRun['created_at'];
      }

      const picked = await readNewestCommitWithScript(options, newRuns);

      if (picked !== null) {
        return picked;
      }
    }

    if (newRunCount === 0 || oldestCreatedAt === null) {
      throw new Error(
        `The passed Main push runs of ${options.repo} hold no commit with the sync script, and GitHub lists no older run`,
      );
    }

    createdAtOrBefore = oldestCreatedAt;
  }
}

async function readRunsPage(
  options: Readonly<CentralSyncCommitOptions>,
  query: Readonly<{ page: number; createdAtOrBefore: string | null }>,
): Promise<unknown[]> {
  const params = new URLSearchParams({
    branch: 'main',
    event: 'push',
    status: 'success',
    per_page: String(pageSize),
    page: String(query.page),
  });

  if (query.createdAtOrBefore !== null) {
    params.set('created', `<=${query.createdAtOrBefore}`);
  }

  const response = await options.fetch(
    `https://api.github.com/repos/${options.repo}/actions/workflows/main.yml/runs?${params.toString()}`,
    {
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${options.token}`,
        'x-github-api-version': '2022-11-28',
      },
    },
  );

  if (!response.ok) {
    throw new Error(`Cannot list the runs of ${options.repo}: ${response.status}`);
  }

  const body: unknown = await response.json();

  const runs: unknown = isRecord(body) ? body['workflow_runs'] : undefined;

  return Array.isArray(runs) ? runs.map((run: unknown) => run) : [];
}

async function readNewestCommitWithScript(
  options: Readonly<CentralSyncCommitOptions>,
  runs: readonly unknown[],
): Promise<string | null> {
  const passed = collectPassedCommits(runs, options.repo);

  const withScript = new Set<string>();

  for (const commit of passed) {
    const hasScript = await options.probeRunScript(commit);

    if (hasScript) {
      withScript.add(commit);
    }
  }

  return pickCentralSyncCommit(passed, withScript);
}

// Writes the sha step output with the commit to sync, and writes none when no run qualifies: the
// sync then does nothing and the step ends green.
export async function writeCentralSyncCommit(
  options: Readonly<CentralSyncCommitOptions>,
): Promise<number> {
  try {
    const commit = await readCentralSyncCommit(options);

    if (commit === null) {
      options.writeOutput(
        '::warning::No Main push run on main has passed with the sync script in its commit, so nothing syncs.\n',
      );

      return 0;
    }

    options.writeOutput(`Syncing ${commit}, the newest commit whose Main push run passed.\n`);

    await writeStepOutputs({ appendText: options.appendText }, options.outputPath, {
      sha: commit,
    });

    return 0;
  } catch (error) {
    options.writeOutput(`::error::${error instanceof Error ? error.message : String(error)}\n`);

    return 1;
  }
}

if (import.meta.main) {
  const env = { PATH: process.env['PATH'], HOME: process.env['HOME'] };

  process.exitCode = await writeCentralSyncCommit({
    repo: process.env['REPO'] ?? '',
    token: process.env['GH_TOKEN'] ?? '',
    outputPath: process.env['GITHUB_OUTPUT'] ?? '',
    fetch,
    probeRunScript: async (commit) => {
      const found = await runCommand(['git', 'cat-file', '-e', `${commit}:${runScriptPath}`], {
        cwd: process.cwd(),
        env,
      });

      return found.exitCode === 0;
    },
    appendText: nodeFileSystem.appendText,
    writeOutput: (text) => {
      process.stdout.write(text);
    },
  });
}
