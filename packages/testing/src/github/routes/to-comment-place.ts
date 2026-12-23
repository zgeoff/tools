import type { z } from 'zod';
import type { CommentPlace } from '../pulls/is-commentable.ts';
import type { commentPlaceSchema } from './comment-place-schema.ts';

// The place the body names. A comment on a whole file names no line.
export function toCommentPlace(comment: z.infer<typeof commentPlaceSchema>): CommentPlace {
  const side = comment.side ?? 'RIGHT';

  return {
    path: comment.path,
    line: comment.line ?? null,
    side,
    startLine: comment.start_line ?? null,
    startSide: comment.start_side ?? side,
  };
}
