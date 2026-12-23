import type { RecordedRequest } from '../../server/types.ts';

// Takes the request's place in the log as it comes in, so a request whose body streams in slowly
// keeps it. The body is filled in once it has arrived.
export function addArrival(requests: RecordedRequest[], request: Request): RecordedRequest {
  const url = new URL(request.url);

  const arrived = {
    method: request.method,
    path: `${url.pathname}${url.search}`,
    headers: Object.fromEntries(request.headers),
    body: '',
  };

  requests.push(arrived);

  return arrived;
}
