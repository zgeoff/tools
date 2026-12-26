import { isAbsolute } from 'node:path';
import { isRecord } from '@zgeoff/std';
import type { Harness } from './harness.ts';
import { readProjectDir } from './read-project-dir.ts';
import type { SkillGateContext } from './types.ts';

export interface ReadRepoContextOptions {
  readonly harness: Harness;
  readonly payload: unknown;
  readonly env: Readonly<Record<string, string | undefined>>;
}

// The project is the one in CLAUDE_PROJECT_DIR, or else the git top level of the payload's cwd.
export async function readRepoContext(options: ReadRepoContextOptions): Promise<SkillGateContext> {
  const projectDir = await readProjectDir(resolvePayloadCwd(options.payload), options.env);

  const home = options.env['HOME'];
  const codexHome = options.env['CODEX_HOME'];
  const homeDir = home === undefined || home === '' ? null : home;
  const context = { harness: options.harness, projectDir, homeDir };

  return options.harness === 'codex' && codexHome !== undefined && isAbsolute(codexHome)
    ? { ...context, codexHome }
    : context;
}

function resolvePayloadCwd(payload: unknown): string {
  return isRecord(payload) && typeof payload['cwd'] === 'string' ? payload['cwd'] : process.cwd();
}
