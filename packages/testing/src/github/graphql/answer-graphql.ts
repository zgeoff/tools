import { GraphQLError, execute, validate } from 'graphql';
import { answerError } from '../http/answer-error.ts';
import { answerJSON } from '../http/answer-json.ts';
import { buildRootValue } from './build-root-value.ts';
import { collectUnanswered } from './collect-unanswered.ts';
import { GraphQLRefusalError } from './graphql-refusal-error.ts';
import { graphqlSchema } from './graphql-schema.ts';
import { parseGraphQLRequest } from './parse-graphql-request.ts';
import type { GraphQLCall } from './types.ts';

export interface GraphQLRequest {
  readonly method: string;
  readonly path: string;
  readonly text: string;
}

// The answer to a GraphQL request: 200 with the data, and with errors for what was refused.
export async function answerGraphQL(call: GraphQLCall, request: GraphQLRequest): Promise<Response> {
  const body = parseGraphQLRequest(request.text);
  const unanswered = body.isValid ? collectUnanswered(body.document) : [];

  if (unanswered.length > 0) {
    return answerError(
      501,
      `The fake GitHub has no route for ${request.method} ${request.path} naming ${unanswered.join(', ')}`,
    );
  }

  if (call.caller.kind === 'anonymous' || call.caller.kind === 'app') {
    return answerError(401, 'This endpoint requires you to be authenticated.');
  }

  if (!body.isValid) {
    return answerJSON({ errors: [body.error] });
  }

  const invalid = validate(graphqlSchema, body.document);

  if (invalid.length > 0) {
    return answerJSON({ errors: invalid });
  }

  const result = await execute({
    schema: graphqlSchema,
    document: body.document,
    rootValue: buildRootValue(call),
    variableValues: body.variables,
    operationName: body.operationName,
  });

  return result.errors === undefined
    ? answerJSON(result)
    : answerJSON({ ...result, errors: result.errors.map((error) => toResponseError(error)) });
}

// GitHub names the type of a refusal beside its message. Anything a resolver threw that is no
// refusal is a fault in the fake, and is thrown on.
function toResponseError(error: GraphQLError): object {
  const cause = error.originalError;

  if (cause instanceof GraphQLRefusalError) {
    return { type: cause.type, ...error.toJSON() };
  }

  if (cause !== undefined && !(cause instanceof GraphQLError)) {
    throw cause;
  }

  return error.toJSON();
}
