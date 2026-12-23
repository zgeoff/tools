import { createPublicKey, verify } from 'node:crypto';
import { z } from 'zod';
import type { FakeState } from '../state/types.ts';
import type { AppRecord } from '../types.ts';

export type PickedApp =
  | { readonly isValid: true; readonly app: AppRecord }
  | { readonly isValid: false; readonly message: string };

const headerSchema = z.object({ alg: z.literal('RS256') });

const claimsSchema = z.object({
  iss: z.union([z.string(), z.number()]),
  iat: z.int(),
  exp: z.int(),
});

const maxLifetimeSeconds = 600;
const undecodable = 'A JSON web token could not be decoded';

// The app that signed the JWT: its issuer is the app's ID or client ID, its iat is not ahead of
// the clock, and its exp is at most ten minutes ahead.
export function pickApp(state: FakeState, jwt: string): PickedApp {
  const [header = '', payload = '', signature = ''] = jwt.split('.');
  const claims = claimsSchema.safeParse(parseSegment(payload));

  if (!headerSchema.safeParse(parseSegment(header)).success || !claims.success) {
    return { isValid: false, message: undecodable };
  }

  const issuer = String(claims.data.iss);

  const app = [...state.apps.values()].find(
    (candidate) => candidate.clientID === issuer || String(candidate.id) === issuer,
  );

  const isSigned =
    app !== undefined &&
    verify(
      'RSA-SHA256',
      Buffer.from(`${header}.${payload}`),
      createPublicKey(app.privateKey),
      Buffer.from(signature, 'base64url'),
    );

  if (app === undefined || !isSigned) {
    return { isValid: false, message: undecodable };
  }

  const now = Math.floor(state.settings.now() / 1000);

  if (claims.data.iat > now) {
    return {
      isValid: false,
      message:
        "'Issued at' claim ('iat') must be an Integer representing the time that the assertion was issued",
    };
  }

  if (claims.data.exp <= now) {
    return {
      isValid: false,
      message:
        "'Expiration time' claim ('exp') must be a numeric value representing the future time at which the assertion expires",
    };
  }

  if (claims.data.exp > now + maxLifetimeSeconds) {
    return { isValid: false, message: "'Expiration time' claim ('exp') is too far in the future" };
  }

  return { isValid: true, app };
}

function parseSegment(segment: string): unknown {
  const text = Buffer.from(segment, 'base64url').toString('utf8');

  try {
    const value: unknown = JSON.parse(text);

    return value;
  } catch {
    return null;
  }
}
