import { answerRequest } from './answer-request.ts';
import type { Fake } from './answer-request.ts';

// Records the request, then answers it through the wrappers, the newest first. Each wrapper and the
// fake read their own copy of the request.
export async function answerArrival(fake: Fake, request: Request): Promise<Response> {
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

  requests[slot] = { ...arrived, body: await request.clone().text() };

  let answer = () => answerRequest(fake, request.clone());

  for (const wrap of fake.state.interceptors) {
    const inner = answer;

    answer = () => Promise.resolve(wrap(request.clone(), inner));
  }

  return answer();
}
