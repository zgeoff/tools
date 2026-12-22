import { GraphQLRefusalError } from './graphql-refusal-error.ts';

export function toNodeError(id: string): GraphQLRefusalError {
  return new GraphQLRefusalError({
    type: 'NOT_FOUND',
    message: `Could not resolve to a node with the global id of '${id}'`,
  });
}
