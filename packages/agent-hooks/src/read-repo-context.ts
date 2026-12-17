import { isRecord } from '@zgeoff/std';
import type { Harness } from './harness.ts';
import { readProjectDir } from './read-project-dir.ts';
import type { RepoContext } from './types.ts';

export interface ReadRepoContextOptions {
  readonly harness: Harness;
  readonly payload: unknown;
  readonly env: Readonly<Record<string, string | undefined>>;
}

// The project is the one in CLAUDE_PROJECT_DIR, or else the git top level of the payload's cwd.
export async function readRepoContext(options: ReadRepoContextOptions): Promise<RepoContext> {
  const projectDir = await readProjectDir(resolvePayloadCwd(options.payload), options.env);

  return { harness: options.harness, projectDir, homeDir: options.env['HOME'] ?? null };
}

function resolvePayloadCwd(payload: unknown): string {
  return isRecord(payload) && typeof payload['cwd'] === 'string' ? payload['cwd'] : process.cwd();
}
