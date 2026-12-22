import { z } from 'zod';
import { parseOperation } from './parse-operation.ts';
import type { Operation, OperationRefusal } from './types.ts';

const bodySchema = z.object({
  query: z.string(),
  variables: z.record(z.string(), z.unknown()).nullish(),
  operationName: z.string().nullish(),
});

// The operation the body of a request runs, or null when it holds none.
export function parseGraphQLRequest(text: string): Operation | OperationRefusal | null {
  const body = bodySchema.safeParse(parseJSON(text));

  return body.success
    ? parseOperation(
        body.data.query,
        body.data.variables ?? {},
        body.data.operationName ?? undefined,
      )
    : null;
}

function parseJSON(text: string): unknown {
  try {
    const value: unknown = JSON.parse(text);

    return value;
  } catch {
    return undefined;
  }
}
