import { answerRequest } from './answer-request.ts';
import type { Fake } from './answer-request.ts';
import { answerReset } from './answer-reset.ts';

// Records the request, then answers it through the wrappers, the newest first. Each wrapper and the
// fake read their own copy of the request. arrivedAt is the reset count when the request came in.
export async function answerArrival(
  fake: Fake,
  request: Request,
  arrivedAt = fake.state.resets,
): Promise<Response> {
  if (fake.state.resets !== arrivedAt) {
    return answerReset();
  }

  const requests = fake.state.requests;

  const url = new URL(request.url);

  const arrived = {
    method: request.method,
    path: `${url.pathname}${url.search}`,
    headers: Object.fromEntries(request.headers),
    body: '',
  };

  // The slot is taken on arrival, so a request whose body streams in slowly keeps its place.
  const slot = requests.push(arrived) - 1;

  const body = await request.clone().text();

  // A reset empties the log and the records, which are then another test's.
  if (fake.state.resets !== arrivedAt) {
    return answerReset();
  }

  requests[slot] = { ...arrived, body };

  let answer = () => answerRequest(fake, request.clone(), arrivedAt);

  for (const wrap of fake.state.interceptors) {
    const inner = answer;

    answer = () => Promise.resolve(wrap(request.clone(), inner));
  }

  return answer();
}
