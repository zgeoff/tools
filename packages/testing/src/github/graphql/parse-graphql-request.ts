import { GraphQLError, parse } from 'graphql';
import type { DocumentNode } from 'graphql';
import { z } from 'zod';

const bodySchema = z.object({
  query: z.string(),
  variables: z.record(z.string(), z.unknown()).nullish(),
  operationName: z.string().nullish(),
});

export type GraphQLBody =
  | {
      readonly isValid: true;
      readonly document: DocumentNode;
      readonly variables: Readonly<Record<string, unknown>>;
      readonly operationName: string | null;
    }
  | { readonly isValid: false; readonly error: GraphQLError | { readonly message: string } };

// The document the body of a request holds, with what it runs it with.
export function parseGraphQLRequest(text: string): GraphQLBody {
  const body = bodySchema.safeParse(parseJSON(text));

  if (!body.success) {
    return { isValid: false, error: { message: 'A query attribute must be a GraphQL document' } };
  }

  try {
    return {
      isValid: true,
      document: parse(body.data.query),
      variables: body.data.variables ?? {},
      operationName: body.data.operationName ?? null,
    };
  } catch (error) {
    // Anything else is a failure of the parser itself.
    if (error instanceof GraphQLError) {
      return { isValid: false, error };
    }

    throw error;
  }
}

function parseJSON(text: string): unknown {
  try {
    const value: unknown = JSON.parse(text);

    return value;
  } catch {
    return undefined;
  }
}
