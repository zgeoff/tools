import type { AppCall } from '../http/types.ts';
import { renderDeliveryItem } from '../render/render-delivery-item.ts';
import type { DeliveryRecord } from '../types.ts';
import { answerDeliveryJSON, toDeliveryText } from './to-delivery-text.ts';

// The app's deliveries, the newest first, a page at a time. The cursor names the last delivery of
// the page before, so a delivery that arrives between two reads moves no other.
export function answerDeliveries(call: AppCall): Response {
  const query = call.url.searchParams;
  const status = query.get('status');
  const cursor = query.get('cursor');

  const matching = [...call.state.deliveries.values()]
    .filter(
      (delivery) =>
        delivery.appID === call.app.id &&
        (status === null || delivery.statusCode < 400 === (status === 'success')),
    )
    .toSorted(compareNewest);

  const last = call.state.deliveries.get(cursor?.replace(/^v1_/u, '') ?? '');

  const rest =
    last === undefined ? matching : matching.filter((item) => compareNewest(last, item) < 0);

  const asked = Math.trunc(Number(query.get('per_page') ?? '30'));
  const wanted = asked > 0 ? asked : 30;
  const perPage = Math.min(wanted, call.state.settings.maxPageSize);
  const page = rest.slice(0, perPage);
  const text = page.map((item) => toDeliveryText(item.id, renderDeliveryItem(item))).join(',');

  return answerDeliveryJSON(`[${text}]`, buildNextLink(call, rest.length > perPage, page.at(-1)));
}

function compareNewest(left: DeliveryRecord, right: DeliveryRecord): number {
  return (
    right.deliveredAt.localeCompare(left.deliveredAt) || Number(BigInt(right.id) - BigInt(left.id))
  );
}

function buildNextLink(
  call: AppCall,
  hasMore: boolean,
  last: DeliveryRecord | undefined,
): Record<string, string> {
  if (!hasMore || last === undefined) {
    return {};
  }

  const next = new URL(call.url);

  next.searchParams.set('cursor', `v1_${last.id}`);

  return { link: `<${next.href}>; rel="next"` };
}
