import { expect, test } from 'bun:test';
import { createVerify, generateKeyPairSync } from 'node:crypto';
import { buildAppJWT } from './build-app-jwt.ts';

test('it signs a token that the App key verifies, issued by the client ID', () => {
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const privateKey = pair.privateKey.export({ type: 'pkcs1', format: 'pem' }).toString();
  const jwt = buildAppJWT({ clientID: 'Iv1.tea', privateKey, nowSeconds: 1_000_000 });
  const [header = '', payload = '', signature = ''] = jwt.split('.');

  const isValid = createVerify('RSA-SHA256')
    .update(`${header}.${payload}`)
    .verify(pair.publicKey, Buffer.from(signature, 'base64url'));

  expect(isValid).toBe(true);

  expect(JSON.parse(Buffer.from(payload, 'base64url').toString())).toStrictEqual({
    iat: 999_940,
    exp: 1_000_540,
    iss: 'Iv1.tea',
  });
});
