import { parseShellWords } from '../../shell/parse-shell-words.ts';
import { collectSteps } from '../collect-steps.ts';
import { findMember } from '../find-member.ts';
import type { Job, RepoMove } from '../types.ts';
import { isWorkflowCall } from './is-workflow-call.ts';

const filterActionPattern =
  /^(?:dorny\/paths-filter|tj-actions\/changed-files|step-security\/changed-files|trilom\/file-changes-action|jitterbit\/get-changed-files)(?:@|$)/u;

const scriptActionPattern = /^actions\/github-script(?:@|$)/u;

// A github-script step that lists the files of the pull request through the API, by an Octokit
// method or by the REST route of the pull request's files or of a comparison.
const fileListPattern =
  /\b(?:listFiles|compareCommits(?:WithBasehead)?)\b|\/pulls\/[^/\s'"`]+\/files\b|\/compare\/[^\s'"`]+/u;

// What the job uses to read the files a pull request changes, other than paths-changed.yml, so that
// it can skip on them. A step that only prints the files, such as a bare `git diff --name-only`,
// skips nothing.
export function findFileFilter(job: Job, move: RepoMove): string | undefined {
  if (isWorkflowCall(findMember(job.definition, 'uses'), 'paths-changed.yml', move)) {
    return undefined;
  }

  for (const step of collectSteps(job)) {
    const action = findMember(step, 'uses');
    const run = findMember(step, 'run');
    const script = findMember(findMember(step, 'with'), 'script');

    if (typeof action === 'string' && filterActionPattern.test(action)) {
      return action.split('@')[0];
    }

    if (
      typeof action === 'string' &&
      scriptActionPattern.test(action) &&
      typeof script === 'string' &&
      fileListPattern.test(script)
    ) {
      return 'actions/github-script';
    }

    if (typeof run === 'string' && isDiffOutputUsed(run)) {
      return 'git diff --name-only';
    }
  }

  return undefined;
}

const diffSubstitutionPattern = /(?:\$\(|`)\s*git\s+diff\b[^)`]*--name-/u;

// Whether a git diff that lists file names pipes or redirects its output, or sits in a command
// substitution, which is how a run keeps the list.
function isDiffOutputUsed(run: string): boolean {
  if (diffSubstitutionPattern.test(run)) {
    return true;
  }

  const words = parseShellWords(run);
  let start = 0;

  for (const [index, word] of [...words, undefined].entries()) {
    if (word !== undefined && !word.isOperator) {
      continue;
    }

    const command = words.slice(start, index);

    if (isNameListDiff(command.map((part) => part.text)) && isConsumed(command, word?.text)) {
      return true;
    }

    start = index + 1;
  }

  return false;
}

function isNameListDiff(command: readonly string[]): boolean {
  const [name, subcommand, ...rest] = command;

  return name === 'git' && subcommand === 'diff' && rest.some((word) => word.startsWith('--name-'));
}

function isConsumed(
  command: readonly { readonly text: string }[],
  operator: string | undefined,
): boolean {
  return operator === '|' || command.some((word) => word.text.startsWith('>'));
}
