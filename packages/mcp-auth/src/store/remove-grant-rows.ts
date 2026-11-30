import type { Kysely } from 'kysely';
import type { GrantID } from '../types.ts';
import type { Store } from './open-store.ts';
import type { StoreSchema } from './store-schema.ts';

// One delete ends a grant: every token and session of it references the row
// with on delete cascade. The hook runs after the delete commits.
export async function removeGrantRows(
  store: Store,
  grantIDs: readonly GrantID[],
): Promise<GrantID[]> {
  if (grantIDs.length === 0) {
    return [];
  }

  const removed = await buildGrantRemoval(store.db, grantIDs).execute();

  const removedIDs = removed.map((row) => row.id);

  for (const grantID of removedIDs) {
    store.options.onGrantRevoked(grantID);
  }

  return removedIDs;
}

// The delete itself, so a test can compile it and run it on another connection.
export function buildGrantRemoval(db: Kysely<StoreSchema>, grantIDs: readonly GrantID[]) {
  return db.deleteFrom('user').where('id', 'in', grantIDs).returning('id');
}
