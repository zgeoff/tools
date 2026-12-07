import { expect, test } from 'bun:test';
import { ORPCError } from '@orpc/client';
import { buildErrorResult } from './build-error-result.ts';
import { isConnectionError } from './is-connection-error.ts';

test.each([
  'TIMEOUT',
  'TOO_MANY_REQUESTS',
  'BAD_GATEWAY',
  'SERVICE_UNAVAILABLE',
  'GATEWAY_TIMEOUT',
])('it gives unavailable for an undeclared %s', (code) => {
  const result = buildErrorResult(
    new ORPCError(code, { message: 'Try later.' }),
    isConnectionError,
  );

  expect(result).toStrictEqual({ kind: 'unavailable', message: 'Try later.' });
});

test.each([408, 429, 502, 503, 504])(
  'it gives unavailable for an error whose status is %d',
  (status) => {
    const error = Object.assign(new Error('The gateway is down.'), { status });
    const result = buildErrorResult(error, isConnectionError);

    expect(result).toStrictEqual({ kind: 'unavailable', message: 'The gateway is down.' });
  },
);

test('it gives unavailable for an error whose response has a gateway status', () => {
  const error = Object.assign(new Error('The gateway is down.'), { response: { status: 502 } });
  const result = buildErrorResult(error, isConnectionError);

  expect(result).toStrictEqual({ kind: 'unavailable', message: 'The gateway is down.' });
});

test.each(['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'ETIMEDOUT', 'ConnectionRefused'])(
  'it gives unavailable for an error with the code %s',
  (code) => {
    const error = Object.assign(new TypeError('Unable to connect.'), { code });
    const result = buildErrorResult(error, isConnectionError);

    expect(result).toStrictEqual({ kind: 'unavailable', message: 'Unable to connect.' });
  },
);

test('it gives unavailable for an error whose cause has a connection code', () => {
  const cause = Object.assign(new Error('connect failed'), { code: 'ECONNRESET' });

  const error = new TypeError('fetch failed', { cause });

  const result = buildErrorResult(error, isConnectionError);

  expect(result).toStrictEqual({ kind: 'unavailable', message: 'fetch failed' });
});

test('it gives refused for a declared error whose code is a gateway code', () => {
  const error = Object.assign(new ORPCError('SERVICE_UNAVAILABLE', { message: 'Closed today.' }), {
    defined: true,
  });

  const result = buildErrorResult(error, isConnectionError);

  expect(result).toStrictEqual({
    kind: 'refused',
    code: 'SERVICE_UNAVAILABLE',
    message: 'Closed today.',
  });
});

test('it gives usage for a declared BAD_REQUEST, with the path keys of its issues', () => {
  const error = Object.assign(
    new ORPCError('BAD_REQUEST', {
      message: 'Invalid input.',
      data: {
        issues: [
          { message: 'Required', path: ['authors', { key: 0 }, 'name'] },
          { message: 'Too long' },
          { path: ['title'] },
        ],
      },
    }),
    { defined: true },
  );

  const result = buildErrorResult(error, isConnectionError);

  expect(result).toStrictEqual({
    kind: 'usage',
    message: 'Invalid input.',
    issues: [
      { path: ['authors', 0, 'name'], message: 'Required' },
      { path: [], message: 'Too long' },
    ],
  });
});

test.each(['FORBIDDEN', 'CONFLICT', 'UNPROCESSABLE_CONTENT'])(
  'it gives refused for an undeclared %s, a code with a 4xx status',
  (code) => {
    const result = buildErrorResult(
      new ORPCError(code, { message: 'Not now.', data: { shelf: 'maps' } }),
      isConnectionError,
    );

    expect(result).toStrictEqual({
      kind: 'refused',
      code,
      message: 'Not now.',
      data: { shelf: 'maps' },
    });
  },
);

test.each(['INTERNAL_SERVER_ERROR', 'NOT_IMPLEMENTED', 'SHELF_COLLAPSED'])(
  'it gives bug for an undeclared %s',
  (code) => {
    const result = buildErrorResult(new ORPCError(code, { message: 'Broken.' }), isConnectionError);

    expect(result).toStrictEqual({ kind: 'bug', message: 'Broken.' });
  },
);

test('it gives bug for a thrown value that is no error', () => {
  const result = buildErrorResult('the shelf fell', isConnectionError);

  expect(result).toStrictEqual({ kind: 'bug', message: 'the shelf fell' });
});
