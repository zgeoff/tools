import { z } from 'zod';
import { createAppClient } from './create-app-client.ts';
import { readJSON, sendJSON } from './github-client.ts';
import type { InstallationToken, InstallationTokenRequest, TokenMinter } from './types.ts';

const installationSchema = z.object({ id: z.number() });
const tokenSchema = z.object({ token: z.string(), expires_at: z.string() });

// Mints a token for one repo, so a repo that the App cannot reach fails alone.
export async function mintInstallationToken(
  minter: Readonly<TokenMinter>,
  request: Readonly<InstallationTokenRequest>,
): Promise<InstallationToken> {
  const app = createAppClient(minter);
  const [, name = ''] = request.repo.split('/');

  const installation = await readJSON(
    app,
    `/repos/${request.repo}/installation`,
    installationSchema,
  );

  const minted = await sendJSON(
    app,
    {
      method: 'POST',
      path: `/app/installations/${installation.id}/access_tokens`,
      body: { repositories: [name], permissions: request.permissions },
    },
    tokenSchema,
  );

  return { token: minted.token, expiresAt: minted.expires_at };
}
