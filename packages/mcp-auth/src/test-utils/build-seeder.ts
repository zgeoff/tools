import type { Database } from 'bun:sqlite';
import type { GrantID, MCPAuth } from '../types.ts';
import { authorizeTestClient } from './authorize-test-client.ts';
import { seedClient } from './seed-client.ts';
import { seedEnrollmentToken } from './seed-enrollment-token.ts';
import { seedKeyBoundAccessTokens } from './seed-key-bound-access-tokens.ts';
import { seedPasskey } from './seed-passkey.ts';
import { seedRemovedGrant } from './seed-removed-grant.ts';

export interface TestDeps {
  readonly auth: MCPAuth<string, unknown>;

  // The seeds that write rows directly write to it.
  readonly database: Database;

  // A second connection on the same file, for the seeds that stand in for another process.
  readonly otherDatabase?: Database;
}

export function buildSeeder(deps: TestDeps) {
  return {
    client: (input?: Parameters<typeof seedClient>[1]) => seedClient(deps.auth, input),
    enrollmentToken: () => seedEnrollmentToken(deps.auth),
    passkey: (input: Parameters<typeof seedPasskey>[1]) => seedPasskey(deps.auth, input),
    grant: (input: Parameters<typeof authorizeTestClient>[1]) =>
      authorizeTestClient(deps.auth, input),
    keyBoundAccessTokens: () => {
      seedKeyBoundAccessTokens(deps.database);
    },
    removedGrant: (grantID: GrantID) => {
      seedRemovedGrant(deps.otherDatabase ?? deps.database, grantID);
    },
  };
}
