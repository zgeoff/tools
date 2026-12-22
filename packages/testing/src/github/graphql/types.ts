import type { Caller } from '../http/types.ts';
import type { FakeState } from '../state/types.ts';

export interface Field {
  readonly name: string;

  // The key of the answer: the alias, or the name with none.
  readonly key: string;

  // With each variable replaced by its value.
  readonly args: Readonly<Record<string, unknown>>;
  readonly fields: readonly Field[];
}

export interface Operation {
  readonly type: 'query' | 'mutation' | 'subscription';
  readonly fields: readonly Field[];
}

// Why no operation of a document runs.
export interface OperationRefusal {
  readonly refusal: string;
}

export interface GraphQLCall {
  readonly state: FakeState;
  readonly caller: Caller;
}

export interface GraphQLError {
  readonly type: 'NOT_FOUND' | 'FORBIDDEN' | 'UNPROCESSABLE';
  readonly message: string;
}

export type Resolved =
  | { readonly isValid: true; readonly value: unknown }
  | { readonly isValid: false; readonly error: GraphQLError };

export type Resolver = (call: GraphQLCall, field: Field) => Resolved;
