import { match } from 'ts-pattern';
import type { Harness } from './harness.ts';
import { runPrGate } from './pr-gate/run-pr-gate.ts';
import { readRepoContext } from './read-repo-context.ts';
import { runSkillGate } from './skill-gate/run-skill-gate.ts';
import type { AgentHookHandler, HookResult, RepoContext } from './types.ts';

const HANDLERS: readonly AgentHookHandler[] = [runSkillGate, runPrGate];

export interface AgentHookOptions {
  readonly harness: Harness;
}

export async function runAgentHook(options: AgentHookOptions): Promise<never> {
  const payload: unknown = await Bun.stdin.json().catch(() => null);
  const context = await readRepoContext({ harness: options.harness, payload, env: process.env });
  const result = await runHandlers(HANDLERS, payload, context);

  return match(result)
    .with({ kind: 'block' }, (block) => {
      console.error(block.message);

      return process.exit(2);
    })
    .with({ kind: 'allow' }, (allow) => {
      if (allow.output !== undefined) {
        console.log(JSON.stringify(allow.output));
      }

      return process.exit(0);
    })
    .exhaustive();
}

async function runHandlers(
  handlers: readonly AgentHookHandler[],
  payload: unknown,
  context: RepoContext,
): Promise<HookResult> {
  let output: object | undefined;

  for (const handler of handlers) {
    const result = await handler(payload, context);

    if (result.kind === 'block') {
      return result;
    }

    output ??= result.output;
  }

  return output === undefined ? { kind: 'allow' } : { kind: 'allow', output };
}
