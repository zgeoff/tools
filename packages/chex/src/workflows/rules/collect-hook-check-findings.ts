import { findChexArgs } from '../../ci-plan/find-chex-args.ts';
import type { ShellWord } from '../../shell/parse-shell-words.ts';
import { collectCommandNames } from '../collect-command-names.ts';
import { collectRunCommands } from '../collect-run-commands.ts';
import { findMember } from '../find-member.ts';
import { isList } from '../is-list.ts';
import type { HookFile, MovedRepo } from '../types.ts';
import { buildRuleFinding } from './build-rule-finding.ts';
import { isSharedCheckScript } from './is-shared-check-script.ts';
import type { RuleFinding } from './types.ts';

// audit and check:docs are shared checks that every run makes.
const sharedScripts = new Set(['audit', 'check:docs']);

export function collectHookCheckFindings(hook: HookFile, repo: MovedRepo): RuleFinding[] {
  if (repo.plan.kind !== 'planned') {
    return [];
  }

  const listed = new Set(repo.plan.plan.scripts);

  return collectPrePushRuns(findMember(hook.document, 'pre-push')).flatMap((run) => {
    const line = Math.max(
      hook.lines.findIndex((text) => text.includes(run.split('\n')[0] ?? run)) + 1,
      1,
    );

    return collectRunCommands(run).flatMap((words) => {
      const script = findHookScript(words, repo.packageScripts);

      if (
        script === undefined ||
        listed.has(script) ||
        sharedScripts.has(script) ||
        isSharedCheckScript(repo.packageScripts?.[script])
      ) {
        return [];
      }

      return [
        {
          ...buildRuleFinding(
            'hook-check-missing-in-ci',
            line,
            `the pre-push hook runs the script ${script}, which .github/ci.yml does not list and no shared check runs; add ${script} to scripts in .github/ci.yml, or remove it from the hook`,
            [line],
          ),
          path: hook.path,
        },
      ];
    });
  });
}

function collectPrePushRuns(node: unknown): string[] {
  if (isList(node)) {
    return node.flatMap((member) => collectPrePushRuns(member));
  }

  if (typeof node !== 'object' || node === null) {
    return [];
  }

  const run = findMember(node, 'run');
  const nested = Object.values(node).flatMap((member: unknown) => collectPrePushRuns(member));

  return typeof run === 'string' ? [run, ...nested] : nested;
}

// The package script of a `bun run <script>` or `bun <script>` command. A command that runs chex is
// one of the shared checks, and a file that bun runs is no package script.
function findHookScript(
  words: readonly ShellWord[],
  packageScripts: Readonly<Record<string, string>> | undefined,
): string | undefined {
  if (findChexArgs(words.map((word) => word.text)) !== undefined) {
    return undefined;
  }

  const names = collectCommandNames(words);
  const script = names?.length === 2 && names[0] === 'bun' ? names[1] : undefined;

  return script !== undefined && packageScripts?.[script] !== undefined ? script : undefined;
}
