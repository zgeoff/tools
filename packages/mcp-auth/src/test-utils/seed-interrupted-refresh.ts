import type { Database } from 'bun:sqlite';
import type { MCPAuth } from '../types.ts';
import type { TestClientAuthorization } from './authorize-test-client.ts';
import { buildFormRequest } from './build-form-request.ts';
import { buildTestRequester } from './build-test-requester.ts';

interface InterruptedRefreshDeps {
  readonly auth: MCPAuth<string, unknown>;
  readonly database: Database;
}

// Refreshes with the token, and breaks the write of its replacement: the token is spent, and the
// grant holds no other.
export async function seedInterruptedRefresh(
  deps: InterruptedRefreshDeps,
  tokens: Pick<TestClientAuthorization, 'clientID' | 'refreshToken'>,
): Promise<void> {
  deps.database.run(`
    create trigger broken_insert before insert on "oauthRefreshToken"
    begin select raise(abort, 'the insert is broken'); end
  `);

  try {
    await deps.auth.routes.token(
      buildFormRequest(
        `${deps.auth.issuer}${deps.auth.paths.machine.token}`,
        new URLSearchParams({
          grant_type: 'refresh_token',
          client_id: tokens.clientID,
          refresh_token: tokens.refreshToken,
        }),
      ),
      buildTestRequester(),
    );
  } finally {
    deps.database.run('drop trigger broken_insert');
  }
}
