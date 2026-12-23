import type { components } from '@octokit/openapi-types';
import { answerNotFound } from '../http/answer-not-found.ts';
import type { Route } from '../http/types.ts';
import { renderDeliveryItem } from '../render/render-delivery-item.ts';
import { answerDeliveries } from './answer-deliveries.ts';
import { answerDeliveryJSON, toDeliveryText } from './to-delivery-text.ts';

export const deliveryRoutes: readonly Route[] = [
  { method: 'GET', path: '/app/hook/deliveries', auth: 'app', answer: answerDeliveries },
  {
    method: 'GET',
    path: '/app/hook/deliveries/{id}',
    auth: 'app',
    answer: (call) => {
      const delivery = call.state.deliveries.get(call.params['id'] ?? '');

      if (delivery?.appID !== call.app.id) {
        return answerNotFound();
      }

      const answer: Omit<components['schemas']['hook-delivery'], 'id'> = {
        ...renderDeliveryItem(delivery),
        url: `${call.htmlBase}/webhook`,
        request: {
          headers: {
            'X-GitHub-Delivery': delivery.guid,
            'X-GitHub-Event': delivery.event,
          },
          payload: toPayload(delivery.payload),
        },
        response: { headers: {}, payload: '' },
      };

      return answerDeliveryJSON(toDeliveryText(delivery.id, answer));
    },
  },
];

function toPayload(payload: unknown): components['schemas']['hook-delivery']['request']['payload'] {
  return typeof payload === 'object' && payload !== null ? { ...payload } : null;
}
