import { createID } from '../state/create-id.ts';
import { formatTimestamp } from '../state/format-timestamp.ts';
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
        const next: CheckRunRecord = { ...current, ...changes, id: current.id };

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
        const createdAt = input.createdAt ?? formatTimestamp(state.settings.now());

        const value: StatusRecord = {
          state: 'success',
          description: null,
          targetURL: null,
          updatedAt: createdAt,
          ...input,
          createdAt,
          id,
        };

        return addRecord(state.statuses, id, value, 'status');
      },
      change: (current, changes) => {
        const next = { ...current, ...changes, id: current.id };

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
  const startedAt = input.startedAt ?? formatTimestamp(state.settings.now());

  const value: CheckRunRecord = {
    appID: null,
    detailsURL: null,
    externalID: null,
    title: null,
    summary: null,
    text: null,
    ...input,
    id,
    status,
    conclusion,
    startedAt,
    completedAt: input.completedAt ?? (status === 'completed' ? startedAt : null),
  };

  return addRecord(state.checkRuns, id, value, 'check run');
}
