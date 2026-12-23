import { z } from 'zod';
import { markdownSchema } from '../http/markdown-schema.ts';

const side = z.enum(['LEFT', 'RIGHT']);

// Where a review comment goes, as both the comment and the review bodies give it.
export const commentPlaceSchema = z.object({
  body: markdownSchema,
  path: z.string(),
  line: z.number().int().optional(),
  side: side.optional(),
  start_line: z.number().int().optional(),
  start_side: side.optional(),
  subject_type: z.enum(['line', 'file']).optional(),
});
