import { answerError } from '../http/answer-error.ts';
import { answerJSON } from '../http/answer-json.ts';
import { collectUnknownFields } from './collect-unknown-fields.ts';
import { parseGraphQLRequest } from './parse-graphql-request.ts';
import { resolvers } from './resolvers.ts';
import type { GraphQLCall, GraphQLError, Operation } from './types.ts';

export interface GraphQLRequest {
  readonly method: string;
  readonly path: string;
  readonly text: string;
}

// The answer to a GraphQL request: 200 with the data, and with errors for what was refused.
export function answerGraphQL(call: GraphQLCall, request: GraphQLRequest): Response {
  const operation = parseGraphQLRequest(request.text);

  if (operation === null) {
    return answerJSON({ errors: [{ message: 'A query attribute must be a GraphQL document' }] });
  }

  if ('refusal' in operation) {
    return answerJSON({ errors: [{ message: operation.refusal }] });
  }

  const unknown = collectUnknownFields(operation);

  if (unknown.length > 0) {
    return answerError(
      501,
      `The fake GitHub has no route for ${request.method} ${request.path} naming ${unknown.join(', ')}`,
    );
  }

  return call.caller.kind === 'anonymous' || call.caller.kind === 'app'
    ? answerError(401, 'This endpoint requires you to be authenticated.')
    : answerOperation(call, operation);
}

function answerOperation(call: GraphQLCall, operation: Operation): Response {
  const data: Record<string, unknown> = {};
  const errors: (GraphQLError & { readonly path: readonly string[] })[] = [];

  for (const field of operation.fields) {
    const resolved = resolvers[operation.type]?.get(field.name)?.(call, field);

    data[field.key] = resolved?.isValid === true ? resolved.value : null;

    if (resolved?.isValid === false) {
      errors.push({ ...resolved.error, path: [field.key] });
    }
  }

  const body = errors.length === 0 ? { data } : { data, errors };

  return answerJSON(body);
}
