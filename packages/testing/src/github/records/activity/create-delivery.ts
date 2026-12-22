import { createID } from '../../state/create-id.ts';
import { formatTimestamp } from '../../state/format-timestamp.ts';
import { toTimestamp } from '../../state/to-timestamp.ts';
import type { FakeState } from '../../state/types.ts';
import type { DeliveryRecord, DeliverySeed } from '../../types.ts';
import { addRecord } from '../add-record.ts';

export function createDelivery(state: FakeState, input: DeliverySeed): DeliveryRecord {
  if (!state.apps.has(input.appID)) {
    throw new Error(`no app has the key ${input.appID}`);
  }

  if (input.id !== undefined && !/^[1-9]\d*$/u.test(input.id)) {
    throw new Error(`a delivery's id is a string of digits, and this one is ${input.id}`);
  }

  const id = input.id ?? createDeliveryID(state);
  const statusCode = input.statusCode ?? 200;

  const value: DeliveryRecord = {
    guid: `guid-${id}`,
    event: 'push',
    action: null,
    payload: {},
    redelivery: false,
    duration: 0.1,
    installationID: null,
    repositoryID: null,
    status: statusCode < 400 ? 'OK' : 'Invalid HTTP Response',
    ...input,
    id,
    statusCode,
    deliveredAt: toTimestamp(input.deliveredAt ?? formatTimestamp(state.settings.now())),
  };

  return addRecord(state.deliveries, id, value, 'delivery');
}

// The next counted id that no seed took.
function createDeliveryID(state: FakeState): string {
  const id = String(createID(state, 'delivery'));

  return state.deliveries.has(id) ? createDeliveryID(state) : id;
}
