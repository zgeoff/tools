import { createID } from '../state/create-id.ts';
import { formatTimestamp } from '../state/format-timestamp.ts';
import { toOptionalTimestamp } from '../state/to-optional-timestamp.ts';
import { toTimestamp } from '../state/to-timestamp.ts';
import type { FakeState } from '../state/types.ts';
import type { CheckRunRecord, CheckRunSeed, FakeGitHubRecords, StatusRecord } from '../types.ts';
import { addRecord } from './add-record.ts';
import { createRecords } from './create-records.ts';

export function createCheckRecords(
  state: FakeState,
): Pick<FakeGitHubRecords, 'checkRuns' | 'statuses'> {
  return {
    checkRuns: createRecords({
      label: 'check run',
      readAll: () => [...state.checkRuns.values()],
      read: (id) => state.checkRuns.get(id),
      add: (input) => createCheckRun(state, input),
      change: (current, changes) => {
        const merged: CheckRunRecord = { ...current, ...changes, id: current.id };

        const next: CheckRunRecord = {
          ...merged,
          startedAt: toTimestamp(merged.startedAt),
          completedAt: toOptionalTimestamp(merged.completedAt) ?? null,
        };

        state.checkRuns.set(current.id, next);

        return next;
      },
    }),
    statuses: createRecords({
      label: 'status',
      readAll: () => [...state.statuses.values()],
      read: (id) => state.statuses.get(id),
      add: (input) => {
        const id = createID(state, 'status', input.id);
        const createdAt = toTimestamp(input.createdAt ?? formatTimestamp(state.settings.now()));

        const value: StatusRecord = {
          state: 'success',
          description: null,
          targetURL: null,
          ...input,
          updatedAt: toTimestamp(input.updatedAt ?? createdAt),
          createdAt,
          id,
        };

        return addRecord(state.statuses, id, value, 'status');
      },
      change: (current, changes) => {
        const merged = { ...current, ...changes, id: current.id };

        const next = {
          ...merged,
          createdAt: toTimestamp(merged.createdAt),
          updatedAt: toTimestamp(merged.updatedAt),
        };

        state.statuses.set(current.id, next);

        return next;
      },
    }),
  };
}

// A run with a conclusion is completed, and one with neither is queued.
export function createCheckRun(state: FakeState, input: CheckRunSeed): CheckRunRecord {
  const id = createID(state, 'check run', input.id);
  const conclusion = input.conclusion ?? null;
  const status = input.status ?? (conclusion === null ? 'queued' : 'completed');
  const startedAt = toTimestamp(input.startedAt ?? formatTimestamp(state.settings.now()));
  const appID = input.appID ?? null;

  const value: CheckRunRecord = {
    detailsURL: null,
    externalID: null,
    title: null,
    summary: null,
    text: null,
    ...input,
    id,
    appID,
    suiteID: input.suiteID ?? findSuiteID(state, input, appID) ?? id,
    status,
    conclusion,
    startedAt,
    completedAt:
      toOptionalTimestamp(input.completedAt) ?? (status === 'completed' ? startedAt : null),
  };

  return addRecord(state.checkRuns, id, value, 'check run');
}

// The suite of the app's first run on the commit.
function findSuiteID(
  state: FakeState,
  input: CheckRunSeed,
  appID: number | null,
): number | undefined {
  return [...state.checkRuns.values()].find(
    (run) => run.repo === input.repo && run.sha === input.sha && run.appID === appID,
  )?.suiteID;
}
