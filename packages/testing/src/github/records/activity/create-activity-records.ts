import { createID } from '../../state/create-id.ts';
import { toOptionalTimestamp } from '../../state/to-optional-timestamp.ts';
import { toTimestamp } from '../../state/to-timestamp.ts';
import type { FakeState } from '../../state/types.ts';
import type {
  DeliveryRecord,
  FakeGitHubRecords,
  ReleaseRecord,
  WorkflowRunRecord,
} from '../../types.ts';
import { buildChanged } from '../build-changed.ts';
import { createRecords } from '../create-records.ts';
import { requireOneWorkflowID } from '../require-one-workflow-id.ts';
import { createDelivery } from './create-delivery.ts';
import { createRelease } from './create-release.ts';
import { createWorkflowRun } from './create-workflow-run.ts';

export function createActivityRecords(
  state: FakeState,
): Pick<FakeGitHubRecords, 'releases' | 'workflowRuns' | 'deliveries'> {
  return {
    releases: createRecords({
      label: 'release',
      readAll: () => [...state.releases.values()],
      read: (id) => state.releases.get(id),
      add: (input) => createRelease(state, input),
      change: (current, changes) => {
        const merged: ReleaseRecord = buildChanged(current, { ...changes, id: current.id });

        const next: ReleaseRecord = {
          ...merged,
          createdAt: toTimestamp(merged.createdAt),
          publishedAt: toOptionalTimestamp(merged.publishedAt) ?? null,
          updatedAt: toTimestamp(merged.updatedAt),
        };

        state.releases.set(current.id, next);

        return next;
      },
    }),
    workflowRuns: createRecords({
      label: 'workflow run',
      readAll: () => [...state.workflowRuns.values()],
      read: (id) => state.workflowRuns.get(id),
      add: (input) => createWorkflowRun(state, input),
      change: (current, changes) => {
        const merged: WorkflowRunRecord = buildChanged(current, { ...changes, id: current.id });

        const next: WorkflowRunRecord = {
          ...merged,
          createdAt: toTimestamp(merged.createdAt),
          updatedAt: toTimestamp(merged.updatedAt),
        };

        requireOneWorkflowID(state.workflowRuns.values(), next);

        // A number given here is as taken as one given to a seed.
        createID(state, 'workflow', next.workflowID);
        createID(state, `run:${next.repo}:${next.workflow}`, next.runNumber);

        state.workflowRuns.set(current.id, next);

        return next;
      },
    }),
    deliveries: createRecords({
      label: 'delivery',
      readAll: () => [...state.deliveries.values()],
      read: (id) => state.deliveries.get(id),
      add: (input) => createDelivery(state, input),
      change: (current, changes) => {
        const merged: DeliveryRecord = buildChanged(current, { ...changes, id: current.id });
        const next: DeliveryRecord = { ...merged, deliveredAt: toTimestamp(merged.deliveredAt) };

        state.deliveries.set(current.id, next);

        return next;
      },
    }),
  };
}
