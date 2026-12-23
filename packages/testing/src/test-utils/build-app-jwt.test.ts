import { expect, test } from 'bun:test';
import { createVerify, generateKeyPairSync } from 'node:crypto';
import { buildAppJWT } from './build-app-jwt.ts';

test('it signs the claims with RS256', () => {
  const keys = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
  });

  const [header = '', payload = '', signature = ''] = buildAppJWT(keys.privateKey, {
    iss: 'Iv1.kiln',
    iat: 100,
    exp: 200,
  }).split('.');

  const isValid = createVerify('RSA-SHA256')
    .update(`${header}.${payload}`)
    .verify(keys.publicKey, signature, 'base64url');

  expect([isValid, Buffer.from(payload, 'base64url').toString()]).toStrictEqual([
    true,
    '{"iss":"Iv1.kiln","iat":100,"exp":200}',
  ]);
});
