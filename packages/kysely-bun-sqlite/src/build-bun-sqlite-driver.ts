import type { Database } from 'bun:sqlite';
import { toRows } from '@zgeoff/std';
import type { CompiledQuery, Driver, QueryResult } from 'kysely';
import { buildSingleConnectionDriver } from './build-single-connection-driver.ts';
import { toBindings } from './to-bindings.ts';

export function buildBunSQLiteDriver(sqlite: Database): Driver {
  return buildSingleConnectionDriver({
    executeQuery<R>(compiledQuery: CompiledQuery): Promise<QueryResult<R>> {
      const stmt = sqlite.query(compiledQuery.sql);
      const bindings = toBindings(compiledQuery.parameters);

      if (stmt.columnNames.length > 0) {
        return Promise.resolve({ rows: toRows<R>(stmt.all(...bindings)) });
      }

      const result = stmt.run(...bindings);

      return Promise.resolve({
        rows: [],
        numAffectedRows: BigInt(result.changes),
        insertId: BigInt(result.lastInsertRowid),
      });
    },

    streamQuery<R>(): AsyncIterableIterator<QueryResult<R>> {
      throw new Error('The bun:sqlite driver does not support streaming queries');
    },
  });
}
