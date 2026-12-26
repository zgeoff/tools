import type { Harness } from './harness.ts';

export type HookResult =
  | { readonly kind: 'allow'; readonly output?: object }
  | { readonly kind: 'block'; readonly message: string };

export interface RepoContext {
  readonly harness: Harness;
  readonly projectDir: string;

  // The user's home folder, whose skill folders count beside the repo's; null when HOME is unset.
  readonly homeDir: string | null;
}

export type AgentHookHandler = (payload: unknown, context: RepoContext) => Promise<HookResult>;

export interface SkillGateContext extends RepoContext {
  readonly codexHome?: string;
}
