import { z } from 'zod';

// The text of an issue, a pull request, a review or a comment. GitHub refuses a longer one with 422,
// "body is too long (maximum is 65536 characters)".
export const markdownSchema = z.string().max(65_536);
