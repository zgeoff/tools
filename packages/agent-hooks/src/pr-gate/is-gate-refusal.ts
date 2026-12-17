import { isGateCandidate } from './is-gate-candidate.ts';
import type { GhPrCommand } from './types.ts';

export interface PrGateFacts {
  // Whether the repo that the command targets installs a chex with the `./pr` export.
  readonly hasChexPr: boolean;

  // The `owner/name` of that repo's origin, or undefined when it has none on GitHub or the hook
  // could not read it.
  readonly originSlug: string | undefined;
}

// Whether the hook refuses the command. It fails open: each fact it cannot tell lets the command
// run, because CI still checks the PR.
export function isGateRefusal(command: GhPrCommand, facts: PrGateFacts): boolean {
  if (!isGateCandidate(command) || !facts.hasChexPr) {
    return false;
  }

  if (command.repo.kind === 'none') {
    return true;
  }

  return command.repo.kind === 'named' && isOriginRepo(command.repo.repo, facts.originSlug);
}

function isOriginRepo(repo: string, originSlug: string | undefined): boolean {
  if (originSlug === undefined) {
    return false;
  }

  const slug = repo
    .trim()
    .replace(/^https?:\/\//u, '')
    .replace(/^github\.com\//u, '')
    .replace(/\.git$/u, '')
    .replace(/\/$/u, '');

  return slug.toLowerCase() === originSlug.toLowerCase();
}
