import { hasErrorCode } from '../browser/has-error-code.ts';

export type PeakResetOutcome =
  | { readonly kind: 'absent' }
  | { readonly kind: 'refused'; readonly warning: string };

// What the preload does when its first write to clear_refs throws. A system without the file, such
// as macOS, has no check to run. A file that refuses the write, as some sandboxes do, turns the
// check off for the process with one warning, because failing every test would block the run.
export function pickPeakResetOutcome(error: unknown): PeakResetOutcome {
  if (hasErrorCode(error, 'ENOENT')) {
    return { kind: 'absent' };
  }

  const cause = error instanceof Error ? error.message : String(error);

  return {
    kind: 'refused',
    warning: `rig: the per-test memory check is off in this test process, because writing to /proc/self/clear_refs failed (${cause}), and without it rig can't reset the peak memory mark before each test\n`,
  };
}
