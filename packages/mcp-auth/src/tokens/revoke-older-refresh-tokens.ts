import { sql } from 'kysely';
import type { Store } from '../store/open-store.ts';
import type { GrantID } from '../types.ts';

// Leaves the newest refresh token of the grant as the only live one. rotatedAt stays null, which
// tells an unused token the core ended from a used one.
export async function revokeOlderRefreshTokens(store: Store, grantID: GrantID): Promise<void> {
  await store.db
    .updateTable('oauthRefreshToken')
    .set({ revoked: new Date(store.options.clock.now()).toISOString() })
    .where('userId', '=', grantID)
    .where('revoked', 'is', null)
    .where('rotatedAt', 'is', null)
    .where(
      sql`rowid`,
      '<',
      sql`(select max(rowid) from "oauthRefreshToken" where "userId" = ${grantID})`,
    )
    .execute();
}
