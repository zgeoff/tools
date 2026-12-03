import { pickRepoPlan } from './pick-repo-plan.ts';
import type { RepoFactsDependencies } from './read-repo-facts.ts';
import { readRepoFacts } from './read-repo-facts.ts';
import type { RegistryRepo, RepoSync } from './types.ts';
import type { RepoPlanDependencies } from './write-repo-plan.ts';
import { writeRepoPlan } from './write-repo-plan.ts';

export interface RepoSyncDependencies extends RepoFactsDependencies, RepoPlanDependencies {}

// Syncs one repo: reads it through the API, picks what to do, and does it. A failure becomes the
// repo's outcome, so the other repos of the run still sync.
export async function runRepoSync(
  dependencies: RepoSyncDependencies,
  repo: string,
  settings: RegistryRepo,
): Promise<RepoSync> {
  try {
    const facts = await readRepoFacts(dependencies, repo, settings);

    return await writeRepoPlan(dependencies, {
      repo,
      state: facts.state,
      plan: pickRepoPlan(facts),
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);

    dependencies.writeOutput(`::error::${repo} failed: ${reason.replaceAll('\n', ' ')}\n`);

    return { repo, outcome: 'failed', reason };
  }
}
