import type { Database } from 'bun:sqlite';

// The token route drops DPoP, so no code of the core makes a key-bound token. This marks every
// stored access token as bound to a key.
export function seedKeyBoundAccessTokens(database: Database): void {
  database.run('update oauthAccessToken set confirmation = ?', ['{"jkt":"thumbprint"}']);
}
