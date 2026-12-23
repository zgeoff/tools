import type { Refusal } from './types.ts';

// What a resolver throws to refuse a request with one of GitHub's error types.
export class GraphQLRefusalError extends Error {
  readonly type: Refusal['type'];

  constructor(refusal: Refusal) {
    super(refusal.message);

    this.name = 'GraphQLRefusalError';
    this.type = refusal.type;
  }
}
