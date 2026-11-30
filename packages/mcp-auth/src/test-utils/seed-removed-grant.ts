import type { Database } from 'bun:sqlite';
import type { GrantID } from '../types.ts';

// Deletes the grant row with the core's own statement, and runs it synchronously, so a race test
// can call it from a statement hook on a second connection.
export function seedRemovedGrant(database: Database, grantID: GrantID): void {
  database.query('delete from "user" where "id" in (?) returning "id"').all(grantID);
}
