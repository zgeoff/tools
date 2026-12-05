import { writeFileSync } from 'node:fs';
import { pickPeakResetOutcome } from './pick-peak-reset-outcome.ts';

// rig tries the write once in its own process, so a host that refuses it gets one warning per run
// however many test processes the run starts.
export function readPeakResetWarning(): string | null {
  try {
    writeFileSync('/proc/self/clear_refs', '5');
  } catch (error) {
    const outcome = pickPeakResetOutcome(error);

    return outcome.kind === 'refused' ? outcome.warning : null;
  }

  return null;
}
