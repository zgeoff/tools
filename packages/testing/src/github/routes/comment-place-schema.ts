import { z } from 'zod';

const side = z.enum(['LEFT', 'RIGHT']);

// Where a review comment goes, as both the comment and the review bodies give it.
export const commentPlaceSchema = z.object({
  body: z.string(),
  path: z.string(),
  line: z.number().int().optional(),
  side: side.optional(),
  start_line: z.number().int().optional(),
  start_side: side.optional(),
  subject_type: z.enum(['line', 'file']).optional(),
});
