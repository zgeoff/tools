import { match } from 'ts-pattern';
import { collectATCSkills } from './collect-atc-skills.ts';
import { collectSessionLoads } from './collect-session-loads.ts';
import { readLoadLedger } from './read-load-ledger.ts';
import { readSessionTranscript } from './read-session-transcript.ts';
import { resolveLedgerPath } from './resolve-state-dir.ts';
import type { HookInput, SessionSkills } from './types.ts';

export function readSessionLoads(hookInput: HookInput): Promise<SessionSkills> {
  return match(hookInput.harness)
    .with('claude-code', () => readClaudeLoads(hookInput))
    .with('codex', async () => ({
      ...(await readLoadLedger(resolveLedgerPath(hookInput))),
      atcSkills: [],
    }))
    .exhaustive();
}

async function readClaudeLoads(hookInput: HookInput): Promise<SessionSkills> {
  const transcript = await readSessionTranscript(hookInput);

  return { ...collectSessionLoads(transcript), atcSkills: collectATCSkills(transcript) };
}
