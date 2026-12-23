import { createSign } from 'node:crypto';

export interface AppJWTClaims {
  readonly iss: string | number;
  readonly iat: number;
  readonly exp: number;
}

// An RS256 JWT as an app signs one.
export function buildAppJWT(privateKey: string, claims: AppJWTClaims): string {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');

  const signature = createSign('RSA-SHA256')
    .update(`${header}.${payload}`)
    .sign(privateKey, 'base64url');

  return `${header}.${payload}.${signature}`;
}
