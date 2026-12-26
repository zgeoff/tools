import { SqliteAdapter, SqliteIntrospector, SqliteQueryCompiler } from 'kysely';
import type { Dialect } from 'kysely';
import { buildWorkerSQLiteDriver } from './build-worker-sqlite-driver.ts';
import type { WorkerSQLiteOptions } from './types.ts';

export function buildWorkerSQLiteDialect(options: WorkerSQLiteOptions): Dialect {
  return {
    createAdapter: () => new SqliteAdapter(),
    createDriver: () => buildWorkerSQLiteDriver(options),
    createIntrospector: (kysely) => new SqliteIntrospector(kysely),
    createQueryCompiler: () => new SqliteQueryCompiler(),
  };
}
