interface Numbered {
  readonly repo: string;
  readonly number: number;
}

// How many comments of the map are on the issue or pull request.
export function countComments(comments: ReadonlyMap<unknown, Numbered>, target: Numbered): number {
  return [...comments.values()].filter(
    (comment) => comment.repo === target.repo && comment.number === target.number,
  ).length;
}
