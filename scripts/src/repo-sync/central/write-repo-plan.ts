import invariant from 'tiny-invariant';
import { match } from 'ts-pattern';
import type { GitHubClient } from './github-client.ts';
import { pickBranchWriteFailure } from './pick-branch-write-failure.ts';
import { pickMainRecheck } from './pick-main-recheck.ts';
import { readBranchHead } from './read-branch-head.ts';
import { readBranchWriteFacts } from './read-branch-write-facts.ts';
import { removeAutoMerge } from './remove-auto-merge.ts';
import { removePullRequest } from './remove-pull-request.ts';
import { removeSyncBranch } from './remove-sync-branch.ts';
import type { RepoPlan, RepoState, RepoSync } from './types.ts';
import { writeAutoMerge } from './write-auto-merge.ts';
import { writePullRequestText } from './write-pull-request-text.ts';
import { writePullRequest } from './write-pull-request.ts';
import { writeSyncBranch } from './write-sync-branch.ts';
import { writeSyncCommits } from './write-sync-commits.ts';

export interface RepoPlanDependencies {
  // The client holds the token of the repo being synced.
  readonly client: GitHubClient;

  // The login of the App's bot, whose commits the sync branch may hold.
  readonly botLogin: string;

  readonly writeOutput: (text: string) => void;
}

export interface RepoPlanRun {
  readonly repo: string;
  readonly state: RepoState;
  readonly plan: RepoPlan;
}

// Does what the plan says and reports the outcome. It decides nothing: the plan holds each choice.
export function writeRepoPlan(
  dependencies: RepoPlanDependencies,
  run: Readonly<RepoPlanRun>,
): Promise<RepoSync> {
  const repo = run.repo;

  return match(run.plan)
    .with({ kind: 'current' }, (): Promise<RepoSync> =>
      Promise.resolve({ repo, outcome: 'current' }),
    )
    .with({ kind: 'read-changes' }, () => {
      throw new Error('the run reached its write step before it computed the changes');
    })
    .with({ kind: 'held' }, (plan) => {
      dependencies.writeOutput(
        `::warning::${repo}: the sync branch holds a commit the App did not write, so the run leaves pull request #${plan.pr} alone.\n`,
      );

      return Promise.resolve<RepoSync>({ repo, outcome: 'held', pr: plan.pr });
    })
    .with({ kind: 'fail' }, (plan) =>
      Promise.resolve<RepoSync>({ repo, outcome: 'failed', reason: plan.reason }),
    )
    .with({ kind: 'waiting' }, (plan) =>
      Promise.resolve<RepoSync>({ repo, outcome: 'pending', pr: plan.pr }),
    )
    .with({ kind: 'close' }, (plan) => closePullRequest(dependencies, run, plan))
    .with({ kind: 'pending' }, (plan) => refreshPullRequest(dependencies, run, plan))
    .with({ kind: 'write' }, (plan) => writePlannedChanges(dependencies, run, plan))
    .exhaustive();
}

type Plan<Kind extends RepoPlan['kind']> = Extract<RepoPlan, { readonly kind: Kind }>;

async function closePullRequest(
  dependencies: RepoPlanDependencies,
  run: Readonly<RepoPlanRun>,
  plan: Plan<'close'>,
): Promise<RepoSync> {
  const removed = await runBranchWrite(dependencies, run, () =>
    removeSyncBranch(dependencies.client, {
      repositoryID: run.state.id,
      head: plan.branchHead,
    }),
  );

  return match(removed)
    .with({ kind: 'held' }, (): RepoSync => ({ repo: run.repo, outcome: 'held', pr: plan.pr }))
    .with({ kind: 'done' }, async (): Promise<RepoSync> => {
      await removePullRequest(dependencies.client, { repo: run.repo, number: plan.pr });

      return { repo: run.repo, outcome: 'closed', pr: plan.pr };
    })
    .exhaustive();
}

type BranchWrite = { readonly kind: 'done' } | { readonly kind: 'held'; readonly pr: number };

// Runs a write of the sync branch. A write that fails because a person pushed to the branch since
// the read holds the repo, and any other failure throws.
async function runBranchWrite(
  dependencies: RepoPlanDependencies,
  run: Readonly<RepoPlanRun>,
  write: () => Promise<void>,
): Promise<BranchWrite> {
  try {
    await write();

    return { kind: 'done' };
  } catch (error) {
    const pr = run.state.pullRequest?.number ?? null;

    const facts = await readBranchWriteFacts(dependencies.client, {
      repo: run.repo,
      base: run.state.base,
      botLogin: dependencies.botLogin,
      expectedHead: run.state.branchHead,
      pr,
    });

    return match(pickBranchWriteFailure(facts))
      .with('rethrow', (): BranchWrite => {
        throw error;
      })
      .with('held', (): BranchWrite => {
        dependencies.writeOutput(
          `::warning::${run.repo}: a commit landed on the sync branch during the run, so the run leaves pull request #${pr} alone.\n`,
        );

        invariant(pr !== null, 'a branch is held only under an open pull request');

        return { kind: 'held', pr };
      })
      .exhaustive();
  }
}

// A pending pull request already holds the desired files, so the run touches only its text and its
// auto-merge.
async function refreshPullRequest(
  dependencies: RepoPlanDependencies,
  run: Readonly<RepoPlanRun>,
  plan: Plan<'pending'>,
): Promise<RepoSync> {
  await writePullRequestText(dependencies.client, {
    repo: run.repo,
    pullRequest: plan.pullRequest,
    text: plan.text,
  });

  if (plan.shouldEnableAutoMerge) {
    const hasMoved = await probeMainMoved(dependencies, run);

    if (hasMoved) {
      throw new Error(mainMovedMessage(run.state.base));
    }

    await enableAutoMerge(dependencies, run.repo, {
      pullRequestID: plan.pullRequest.id,
      head: plan.branchHead,
    });
  }

  return { repo: run.repo, outcome: 'pending', pr: plan.pullRequest.number };
}

async function probeMainMoved(
  dependencies: RepoPlanDependencies,
  run: Readonly<RepoPlanRun>,
): Promise<boolean> {
  const head = await readBranchHead(dependencies.client, run.repo, run.state.base);

  return pickMainRecheck(run.state.baseHead, head) === 'moved';
}

function mainMovedMessage(base: string): string {
  return `${base} moved during the run, so the pins it checked may be out of date; the next run starts again`;
}

async function enableAutoMerge(
  dependencies: RepoPlanDependencies,
  repo: string,
  request: Readonly<{ pullRequestID: string; head: string }>,
): Promise<void> {
  const result = await writeAutoMerge(dependencies.client, request);

  if (result.isOn) {
    return;
  }

  dependencies.writeOutput(
    `::warning::${repo}: auto-merge stays off, so the sync pull request waits for review: ${result.reason.replaceAll('\n', ' ')}\n`,
  );
}

async function writePlannedChanges(
  dependencies: RepoPlanDependencies,
  run: Readonly<RepoPlanRun>,
  plan: Plan<'write'>,
): Promise<RepoSync> {
  const client = dependencies.client;
  const state = run.state;

  const head = await writeSyncCommits(client, {
    repo: run.repo,
    baseHead: state.baseHead,
    baseTree: state.baseTree,
    changes: plan.changes,
  });

  const moved = await runBranchWrite(dependencies, run, () =>
    writeSyncBranch(client, {
      repo: run.repo,
      repositoryID: state.id,
      head,
      previousHead: state.branchHead,
    }),
  );

  return match(moved)
    .with({ kind: 'held' }, (held): RepoSync => ({ repo: run.repo, outcome: 'held', pr: held.pr }))
    .with({ kind: 'done' }, async (): Promise<RepoSync> => {
      // GitHub keeps auto-merge on through a push, so it goes off as soon as the branch moves,
      // and a write that fails leaves it as it was.
      if (plan.shouldDisableAutoMerge && plan.pullRequest !== null) {
        await removeAutoMerge(client, plan.pullRequest.id);
      }

      // No API checks main and writes the branch in one step. A newer pin on main and the pins this
      // pull request writes sit on the same lines, so the pull request conflicts with main and
      // neither auto-merge nor a person can merge it.
      const hasMovedBeforePull = await probeMainMoved(dependencies, run);

      if (hasMovedBeforePull) {
        await restoreSyncBranch(client, { repo: run.repo, state, head });

        throw new Error(mainMovedMessage(state.base));
      }

      const pullRequest = await openOrRefreshPullRequest(dependencies, run, plan);
      const hasMovedAfterPull = await probeMainMoved(dependencies, run);

      if (hasMovedAfterPull) {
        await removeSyncBranch(client, { repositoryID: state.id, head });

        throw new Error(mainMovedMessage(state.base));
      }

      await enableAutoMerge(dependencies, run.repo, { pullRequestID: pullRequest.id, head });

      return {
        repo: run.repo,
        outcome: 'updated',
        pr: pullRequest.number,
        entries: plan.changes.map((change) => change.name),
      };
    })
    .exhaustive();
}

// Puts the sync branch back as the run read it: deleted when it did not exist, else at its old head.
function restoreSyncBranch(
  client: GitHubClient,
  restore: Readonly<{ repo: string; state: RepoState; head: string }>,
): Promise<void> {
  if (restore.state.branchHead === null) {
    return removeSyncBranch(client, { repositoryID: restore.state.id, head: restore.head });
  }

  return writeSyncBranch(client, {
    repo: restore.repo,
    repositoryID: restore.state.id,
    head: restore.state.branchHead,
    previousHead: restore.head,
  });
}

async function openOrRefreshPullRequest(
  dependencies: RepoPlanDependencies,
  run: Readonly<RepoPlanRun>,
  plan: Plan<'write'>,
): Promise<{ readonly id: string; readonly number: number }> {
  if (plan.pullRequest === null) {
    return writePullRequest(dependencies.client, {
      repo: run.repo,
      base: run.state.base,
      text: plan.text,
    });
  }

  await writePullRequestText(dependencies.client, {
    repo: run.repo,
    pullRequest: plan.pullRequest,
    text: plan.text,
  });

  return plan.pullRequest;
}
