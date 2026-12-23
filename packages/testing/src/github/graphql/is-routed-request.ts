import { collectUnanswered } from './collect-unanswered.ts';
import { parseGraphQLRequest } from './parse-graphql-request.ts';

// Whether the fake has an answer for every field the request names. A body that holds no document is
// answered too, with an error.
export function isRoutedRequest(text: string): boolean {
  const body = parseGraphQLRequest(text);

  return !body.isValid || collectUnanswered(body.document).length === 0;
}
