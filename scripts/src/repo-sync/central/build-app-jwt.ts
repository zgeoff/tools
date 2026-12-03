import { createSign } from 'node:crypto';

export interface AppJWTRequest {
  // The App's client ID, which GitHub accepts as the issuer.
  readonly clientID: string;
  readonly privateKey: string;
  readonly nowSeconds: number;
}

export function buildAppJWT(request: Readonly<AppJWTRequest>): string {
  const header = encodeSegment({ alg: 'RS256', typ: 'JWT' });

  // The issued-at time sits a minute back for clock drift, and the token lives 9 minutes.
  const payload = encodeSegment({
    iat: request.nowSeconds - 60,
    exp: request.nowSeconds + 540,
    iss: request.clientID,
  });

  const signature = createSign('RSA-SHA256')
    .update(`${header}.${payload}`)
    .sign(request.privateKey)
    .toString('base64url');

  return `${header}.${payload}.${signature}`;
}

function encodeSegment(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}
