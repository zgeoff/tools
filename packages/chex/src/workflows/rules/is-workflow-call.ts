import type { RepoMove } from '../types.ts';

// Whether a job's uses calls the named workflow file from zgeoff/tools, or by local path in tools
// itself. A repo's own copy of the workflow, or a fork's, does not count.
export function isWorkflowCall(uses: unknown, file: string, move: RepoMove): boolean {
  const prefix = move === 'tools' ? String.raw`(?:\./|zgeoff/tools/)` : 'zgeoff/tools/';

  return (
    typeof uses === 'string' &&
    new RegExp(`^${prefix}\\.github/workflows/${RegExp.escape(file)}(?:@.*)?$`, 'u').test(uses)
  );
}
