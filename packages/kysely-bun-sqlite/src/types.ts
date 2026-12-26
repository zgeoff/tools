import type { QueryResult } from 'kysely';
import type { SQLQueryBinding } from './is-sql-query-binding.ts';

export interface WorkerSQLiteOptions {
  readonly filename: string;
  readonly onWorkerError?: (error: Error) => unknown;
  readonly create?: boolean;
  readonly pragmas?: readonly string[];
}

export interface Statement {
  readonly sql: string;
  readonly bindings: SQLQueryBinding[];
}

export type WorkerReply =
  | { readonly result: QueryResult<unknown> }
  | {
      readonly error: {
        readonly name: string;
        readonly message: string;
        readonly code?: string;
        readonly errno?: number;
        readonly byteOffset?: number;
      };
    };
