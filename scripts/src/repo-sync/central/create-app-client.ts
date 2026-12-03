import { buildAppJWT } from './build-app-jwt.ts';
import type { GitHubClient } from './github-client.ts';
import { createGitHubClient } from './github-client.ts';
import type { TokenMinter } from './types.ts';

// A client that acts as the App itself, with a short-lived token signed by the App's key.
export function createAppClient(minter: Readonly<TokenMinter>): GitHubClient {
  const jwt = buildAppJWT({ ...minter.credentials, nowSeconds: minter.readNowSeconds() });

  return createGitHubClient({ token: jwt, fetch: minter.fetch });
}
