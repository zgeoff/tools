import type { Database } from 'bun:sqlite';
import { buildSQLiteDialect } from '@zgeoff/kysely-bun-sqlite';
import { Kysely } from 'kysely';
import invariant from 'tiny-invariant';
import { buildGrantRemoval } from '../store/remove-grant-rows.ts';
import type { StoreSchema } from '../store/store-schema.ts';
import type { GrantID } from '../types.ts';

// Removes the grant row with the core's own delete, compiled and run synchronously, so a race test
// can call it from a statement hook on a second connection.
export function seedRemovedGrant(database: Database, grantID: GrantID): void {
  const db = new Kysely<StoreSchema>({ dialect: buildSQLiteDialect(database) });

  const removal = buildGrantRemoval(db, [grantID]).compile();
  const bindings = removal.parameters.filter((parameter) => typeof parameter === 'string');

  invariant(bindings.length === removal.parameters.length, 'the grant delete binds only grant IDs');

  database.query(removal.sql).all(...bindings);
}
