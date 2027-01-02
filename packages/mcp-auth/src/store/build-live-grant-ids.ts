import type { Kysely } from 'kysely';
import type { StoreSchema } from './store-schema.ts';

// A query for the grants with an unexpired refresh token that is unrevoked or replaced. better-auth
// spends a token in one write and adds its replacement in a second, so a refresh that stopped
// between them leaves a grant whose only token is a replaced one, and that token still works.
export function buildLiveGrantIDs(db: Kysely<StoreSchema>, at: string) {
  return db
    .selectFrom('oauthRefreshToken')
    .select('oauthRefreshToken.userId')
    .where('oauthRefreshToken.expiresAt', '>', at)
    .where((eb) =>
      eb.or([
        eb('oauthRefreshToken.revoked', 'is', null),
        eb('oauthRefreshToken.rotatedAt', 'is not', null),
      ]),
    );
}
