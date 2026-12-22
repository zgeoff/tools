import type { RecordedRequest } from '../../server/types.ts';
import { addArrival } from './add-arrival.ts';
import { answerRequest } from './answer-request.ts';
import type { Fake } from './answer-request.ts';
import { answerReset } from './answer-reset.ts';

export interface Arrival {
  // The reset count when the request came in.
  readonly resets: number;

  // Its entry in the log, when a caller has taken one already.
  readonly recorded?: RecordedRequest;
}

// Records the request, then answers it through the wrappers, the newest first. Each wrapper and the
// fake read their own copy of the request.
export async function answerArrival(
  fake: Fake,
  request: Request,
  arrival?: Arrival,
): Promise<Response> {
  const arrivedAt = arrival?.resets ?? fake.state.resets;

  if (fake.state.resets !== arrivedAt) {
    return answerReset();
  }

  const requests = fake.state.requests;
  const recorded = arrival?.recorded ?? addArrival(requests, request);

  const body = await request.clone().text();

  // A reset empties the log and the records, which are then another test's.
  if (fake.state.resets !== arrivedAt) {
    return answerReset();
  }

  // Found by identity: an entry before it may have left the log since.
  requests[requests.indexOf(recorded)] = { ...recorded, body };

  let answer = () => answerRequest(fake, request.clone(), arrivedAt);

  for (const wrap of fake.state.interceptors) {
    const inner = answer;

    answer = () => Promise.resolve(wrap(request.clone(), inner));
  }

  return answer();
}
