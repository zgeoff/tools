import { collectUnknownFields } from './collect-unknown-fields.ts';
import { parseGraphQLRequest } from './parse-graphql-request.ts';

// Whether the fake has an answer for every field the request names. A body that names none is
// answered too, with an error.
export function isRoutedRequest(text: string): boolean {
  const operation = parseGraphQLRequest(text);

  return (
    operation === null || 'refusal' in operation || collectUnknownFields(operation).length === 0
  );
}
