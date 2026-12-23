import type { z } from 'zod';
import { answerError } from './answer-error.ts';

export type ParsedBody<Value> =
  | { readonly isValid: true; readonly data: Value }
  | { readonly isValid: false; readonly refusal: Response };

export function parseBody<Value>(schema: z.ZodType<Value>, body: unknown): ParsedBody<Value> {
  const parsed = schema.safeParse(body ?? {});

  if (parsed.success) {
    return { isValid: true, data: parsed.data };
  }

  const fields = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');

  return { isValid: false, refusal: answerError(422, `Invalid request: ${fields}`) };
}
