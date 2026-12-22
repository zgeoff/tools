import type { Resolved } from './types.ts';

export function toNodeError(id: unknown): Resolved {
  return {
    isValid: false,
    error: {
      type: 'NOT_FOUND',
      message: `Could not resolve to a node with the global id of '${String(id)}'`,
    },
  };
}
