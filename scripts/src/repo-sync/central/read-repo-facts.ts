import type { SyncEntry } from '../parse-sync-entries.ts';
import { collectToolsPins } from './collect-tools-pins.ts';
import { collectWorkflowPaths } from './collect-workflow-paths.ts';
import type { GitHubClient } from './github-client.ts';
import { pickRepoPlan } from './pick-repo-plan.ts';
import { probeAppOnlyBranch } from './probe-app-only-branch.ts';
import { readCommitTree } from './read-commit-tree.ts';
import type { RepoChangesDependencies } from './read-repo-changes.ts';
import { readRepoChanges } from './read-repo-changes.ts';
import { readRepoState } from './read-repo-state.ts';
import { readSymlinkTexts } from './read-symlink-texts.ts';
import { readTreeFiles } from './read-tree-files.ts';
import { resolveTargetPath } from './resolve-target-path.ts';
import type { PinOrder } from './tools-checkout.ts';
import type { RegistryRepo, RepoFacts, RepoState, TreeFiles } from './types.ts';

export interface RepoFactsDependencies extends RepoChangesDependencies {
  // The client holds the token of the repo being synced.
  readonly client: GitHubClient;
  readonly manifest: readonly SyncEntry[];
  readonly syncSha: string;
  readonly marker: string;

  // The login of the App's bot, whose commits the sync branch may hold.
  readonly botLogin: string;

  readonly readPinOrder: (pin: string) => Promise<PinOrder>;
}

// Reads what the run decides on: main, the sync branch and its pull request, and the pins. The
// files the repo should hold are computed only when the rest of the facts leave the plan open.
export async function readRepoFacts(
  dependencies: RepoFactsDependencies,
  repo: string,
  settings: RegistryRepo,
): Promise<RepoFacts> {
  const state = await readRepoState(dependencies.client, repo);
  const hasNewerPinOnMain = await probeNewerPin(dependencies, state.files);
  const isAppOnly = await probeAppOnly(dependencies, repo, state);
  const branchFiles = await readBranchFiles(dependencies, repo, state, isAppOnly);

  const hasNewerPinOnBranch =
    branchFiles === null ? false : await probeNewerPin(dependencies, branchFiles);

  const deliveredPaths = await readDeliveredPaths(dependencies, state, hasNewerPinOnBranch);

  const branchOnlyWorkflows =
    branchFiles !== null && hasNewerPinOnBranch
      ? await readBranchOnlyWorkflows(dependencies, state.files, branchFiles)
      : new Map<string, string>();

  const facts: RepoFacts = {
    state,
    syncSha: dependencies.syncSha,
    hasNewerPinOnMain,
    isAppOnly,
    branchFiles,
    hasNewerPinOnBranch,
    marker: dependencies.marker,
    deliveredPaths,
    branchOnlyWorkflows,
    changes: null,
  };

  if (pickRepoPlan(facts).kind !== 'read-changes') {
    return facts;
  }

  const links = await readSymlinkTexts(state.files, dependencies.blobs);

  const changes = await readRepoChanges(dependencies, {
    repo,
    manifest: dependencies.manifest,
    settings,
    files: state.files,
    links,
    syncSha: dependencies.syncSha,
    marker: dependencies.marker,
  });

  return { ...facts, changes };
}

// Whether a workflow of the tree pins a commit after the synced one. A pin that cannot be ordered
// fails the repo, since the run cannot tell whether it would move the pin back.
async function probeNewerPin(
  dependencies: RepoFactsDependencies,
  files: TreeFiles,
): Promise<boolean> {
  const texts: string[] = [];

  for (const path of collectWorkflowPaths(files)) {
    const file = files.get(path);

    if (file !== undefined) {
      const text = await dependencies.blobs.readText(file.sha);

      texts.push(text);
    }
  }

  const orders: PinOrder[] = [];

  for (const pin of collectToolsPins(texts)) {
    const order = await dependencies.readPinOrder(pin);

    orders.push(order);
  }

  if (orders.includes('unknown')) {
    throw new Error(
      'a pinned zgeoff/tools commit is unknown to the checkout, so the run cannot order it',
    );
  }

  return orders.includes('newer');
}

function probeAppOnly(
  dependencies: RepoFactsDependencies,
  repo: string,
  state: RepoState,
): Promise<boolean> {
  if (state.branchHead === null || state.branchHead === state.baseHead) {
    return Promise.resolve(true);
  }

  return probeAppOnlyBranch(dependencies.client, {
    repo,
    base: state.base,
    botLogin: dependencies.botLogin,
  });
}

async function readBranchFiles(
  dependencies: RepoFactsDependencies,
  repo: string,
  state: RepoState,
  isAppOnly: boolean,
): Promise<TreeFiles | null> {
  if (
    state.branchHead === null ||
    state.branchHead === state.baseHead ||
    state.pullRequest === null ||
    !isAppOnly
  ) {
    return null;
  }

  const tree = await readCommitTree(dependencies.client, repo, state.branchHead);

  return readTreeFiles(dependencies.client, repo, tree);
}

// The targets of the manifest at their real paths. Only a branch that pins a newer commit needs
// them, so any other repo reads no symlink for it.
async function readDeliveredPaths(
  dependencies: RepoFactsDependencies,
  state: RepoState,
  hasNewerPinOnBranch: boolean,
): Promise<string[]> {
  if (!hasNewerPinOnBranch) {
    return [];
  }

  const links = await readSymlinkTexts(state.files, dependencies.blobs);

  return dependencies.manifest.flatMap((entry) =>
    entry.files.map((file) => resolveTargetPath(file.target, links)),
  );
}

async function readBranchOnlyWorkflows(
  dependencies: RepoFactsDependencies,
  main: TreeFiles,
  branchFiles: TreeFiles,
): Promise<Map<string, string>> {
  const texts = new Map<string, string>();

  for (const path of collectWorkflowPaths(branchFiles)) {
    const file = branchFiles.get(path);

    if (file !== undefined && !main.has(path)) {
      const text = await dependencies.blobs.readText(file.sha);

      texts.set(path, text);
    }
  }

  return texts;
}
