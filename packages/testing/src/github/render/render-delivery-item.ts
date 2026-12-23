import type { components } from '@octokit/openapi-types';
import type { DeliveryRecord } from '../types.ts';

// The delivery without its id, which a number can't hold exactly.
export type DeliveryItem = Omit<
  components['schemas']['hook-delivery-item'],
  'id' | 'installation_id' | 'repository_id'
> & {
  // The list's schema allows a bigint here, and the schema of one delivery does not.
  readonly installation_id: number | null;
  readonly repository_id: number | null;
};

export function renderDeliveryItem(delivery: DeliveryRecord): DeliveryItem {
  return {
    guid: delivery.guid,
    delivered_at: delivery.deliveredAt,
    redelivery: delivery.redelivery,
    duration: delivery.duration,
    status: delivery.status,
    status_code: delivery.statusCode,
    event: delivery.event,
    action: delivery.action,
    installation_id: delivery.installationID,
    repository_id: delivery.repositoryID,
    throttled_at: null,
  };
}
