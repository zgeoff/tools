import type { FakeGitHub } from '../github/types.ts';
import { buildAppJWT } from './build-app-jwt.ts';

export interface SeededApp {
  // The headers of a request that the app signs.
  readonly headers: Readonly<Record<string, string>>;
}

// An app named potter, installed on acme/kiln as installation 7 and not on acme/shed, with a JWT
// that is good now.
export function seedApp(github: FakeGitHub): SeededApp {
  const app = github.apps.seed({ clientID: 'Iv1.kiln', slug: 'potter' });
  const now = Math.floor(Date.now() / 1000);
  const jwt = buildAppJWT(app.privateKey, { iss: 'Iv1.kiln', iat: now - 30, exp: now + 300 });

  github.repos.seed({ fullName: 'acme/kiln' });
  github.repos.seed({ fullName: 'acme/shed' });
  github.installations.seed({ id: 7, appID: app.id, repos: ['acme/kiln'] });

  return { headers: { authorization: `Bearer ${jwt}` } };
}
