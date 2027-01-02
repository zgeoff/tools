import { sql } from 'kysely';
import type { Store } from '../store/open-store.ts';
import type { GrantID, OAuthClientID } from '../types.ts';
import { deriveTokenHash } from '../utils/derive-token-hash.ts';
import { parseJSONStrings } from '../utils/parse-json-strings.ts';

// A replaced token was used, and no token issued after it was. A stale token has a later one that
// was used. The core revoked a token unused, when an older token was used again.
export type RefreshTokenState = 'live' | 'replaced' | 'stale' | 'revoked' | 'expired';

export interface RefreshToken {
  readonly tokenHash: string;
  readonly grantID: GrantID;
  readonly clientID: OAuthClientID;
  readonly scopes: readonly string[];
  readonly resources: readonly string[];

  // used at least once, whatever its state
  readonly isReplaced: boolean;
  readonly state: RefreshTokenState;
}

// Null for a token the core does not hold.
export async function readRefreshToken(store: Store, token: string): Promise<RefreshToken | null> {
  const tokenHash = deriveTokenHash(token);

  // rowid gives the order of issue: createdAt has whole seconds, and the IDs are random.
  const row = await store.db
    .selectFrom('oauthRefreshToken as held')
    .select((eb) => [
      'held.userId',
      'held.clientId',
      'held.scopes',
      'held.resources',
      'held.expiresAt',
      'held.revoked',
      'held.rotatedAt',
      eb
        .exists(
          eb
            .selectFrom('oauthRefreshToken as later')
            .select('later.id')
            .whereRef('later.userId', '=', 'held.userId')
            .where('later.rotatedAt', 'is not', null)
            .where(sql`later.rowid`, '>', sql`held.rowid`),
        )
        .as('isStale'),
    ])
    .where('held.token', '=', tokenHash)
    .executeTakeFirst();

  if (row === undefined) {
    return null;
  }

  const isReplaced = row.rotatedAt !== null;

  return {
    tokenHash,
    grantID: row.userId,
    clientID: row.clientId,
    scopes: parseJSONStrings(row.scopes) ?? [],
    resources: row.resources === null ? [] : (parseJSONStrings(row.resources) ?? []),
    isReplaced,
    state: pickState({
      isExpired: Date.parse(row.expiresAt) <= store.options.clock.now(),
      isStale: Boolean(row.isStale),
      isReplaced,
      isRevoked: row.revoked !== null,
    }),
  };
}

interface RefreshTokenFacts {
  readonly isExpired: boolean;
  readonly isStale: boolean;
  readonly isReplaced: boolean;
  readonly isRevoked: boolean;
}

function pickState(facts: RefreshTokenFacts): RefreshTokenState {
  if (facts.isExpired) {
    return 'expired';
  }

  if (facts.isStale) {
    return 'stale';
  }

  if (facts.isReplaced) {
    return 'replaced';
  }

  return facts.isRevoked ? 'revoked' : 'live';
}
