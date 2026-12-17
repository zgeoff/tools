import { parseHookInput } from '../skill-gate/parse-hook-input.ts';
import { parseShellCommands } from '../skill-gate/parse-shell-commands.ts';
import type { HookResult, RepoContext } from '../types.ts';
import { buildPrGateMessage } from './build-pr-gate-message.ts';
import { collectGhPrCommands } from './collect-gh-pr-commands.ts';
import { isGateCandidate } from './is-gate-candidate.ts';
import { isGateRefusal } from './is-gate-refusal.ts';
import { probeChexPr } from './probe-chex-pr.ts';
import { readOriginSlug } from './read-origin-slug.ts';
import type { GhPrCommand } from './types.ts';

// Refuses a Bash call that runs `gh pr create`, or `gh pr edit` with a title or a body, in a repo
// whose installed chex has `chex pr`. Unlike the skill gate it fails open: what it cannot read or
// learn lets the call run, because CI checks the PR too.
export async function runPrGate(payload: unknown, context: RepoContext): Promise<HookResult> {
  try {
    return await decide(payload, context);
  } catch {
    return { kind: 'allow' };
  }
}

async function decide(payload: unknown, context: RepoContext): Promise<HookResult> {
  const input = parseHookInput(context.harness, payload);

  if (
    input === null ||
    input.kind !== 'tool' ||
    input.event !== 'PreToolUse' ||
    input.toolName !== 'Bash' ||
    input.command === null
  ) {
    return { kind: 'allow' };
  }

  const shellCommands = parseShellCommands(input.command, { withGuards: true });
  const commands = shellCommands === null ? [] : collectGhPrCommands(shellCommands, input.cwd);

  // No file or git work for a command with no gh pr create or gh pr edit.
  if (commands.length === 0) {
    return { kind: 'allow' };
  }

  const refused = new Set<number>();

  for (const [index, command] of commands.entries()) {
    const isRefusal = await probeRefusal(command);

    if (isRefusal) {
      refused.add(index);
    }
  }

  return refused.size === 0
    ? { kind: 'allow' }
    : { kind: 'block', message: buildPrGateMessage(input.command, commands, refused) };
}

async function probeRefusal(command: GhPrCommand): Promise<boolean> {
  if (command.folder === null || !isGateCandidate(command)) {
    return false;
  }

  const hasChexPr = await probeChexPr(command.folder);

  const originSlug =
    hasChexPr && command.repo.kind === 'named' ? await readOriginSlug(command.folder) : undefined;

  return isGateRefusal(command, { hasChexPr, originSlug });
}
