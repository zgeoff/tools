import type { FileChange } from '../git/collect-file-changes.ts';
import type { DiffSide } from '../types.ts';
import { collectCommentableLines } from './collect-commentable-lines.ts';

export interface CommentPlace {
  readonly path: string;

  // null for a comment on the whole file.
  readonly line: number | null;
  readonly side: DiffSide;
  readonly startLine: number | null;
  readonly startSide: DiffSide;
}

// Whether the pull request's diff holds the place a review comment names.
export function isCommentable(files: readonly FileChange[], place: CommentPlace): boolean {
  const file = files.find((change) => change.path === place.path);

  if (file === undefined) {
    return false;
  }

  if (place.line === null) {
    return true;
  }

  const lines = collectCommentableLines(file.patch ?? '');

  return (
    lines[place.side].has(place.line) &&
    (place.startLine === null || lines[place.startSide].has(place.startLine))
  );
}
