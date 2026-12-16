import { expect, test } from 'bun:test';
import { ORPCError } from '@orpc/client';
import { buildGunshiFlags } from '@zgeoff/gunshi-schema';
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
    [],
  );

  expect(result).toStrictEqual({ kind: 'unavailable', message: 'Try later.' });
});

test.each([408, 429, 502, 503, 504])(
  'it gives unavailable for an error whose status is %d',
  (status) => {
    const error = Object.assign(new Error('The gateway is down.'), { status });
    const result = buildErrorResult(error, isConnectionError, []);

    expect(result).toStrictEqual({ kind: 'unavailable', message: 'The gateway is down.' });
  },
);

test('it gives unavailable for an error whose response has a gateway status', () => {
  const error = Object.assign(new Error('The gateway is down.'), { response: { status: 502 } });
  const result = buildErrorResult(error, isConnectionError, []);

  expect(result).toStrictEqual({ kind: 'unavailable', message: 'The gateway is down.' });
});

test.each(['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'ETIMEDOUT', 'ConnectionRefused'])(
  'it gives unavailable for an error with the code %s',
  (code) => {
    const error = Object.assign(new TypeError('Unable to connect.'), { code });
    const result = buildErrorResult(error, isConnectionError, []);

    expect(result).toStrictEqual({ kind: 'unavailable', message: 'Unable to connect.' });
  },
);

test('it gives unavailable for an error whose cause has a connection code', () => {
  const cause = Object.assign(new Error('connect failed'), { code: 'ECONNRESET' });

  const error = new TypeError('fetch failed', { cause });

  const result = buildErrorResult(error, isConnectionError, []);

  expect(result).toStrictEqual({ kind: 'unavailable', message: 'fetch failed' });
});

test('it gives refused for a declared error whose code is a gateway code', () => {
  const error = Object.assign(new ORPCError('SERVICE_UNAVAILABLE', { message: 'Closed today.' }), {
    defined: true,
  });

  const result = buildErrorResult(error, isConnectionError, []);

  expect(result).toStrictEqual({
    kind: 'refused',
    code: 'SERVICE_UNAVAILABLE',
    message: 'Closed today.',
  });
});

test('it gives usage for a declared BAD_REQUEST, with the flag of each issue whose first key is a field', () => {
  const flags = buildGunshiFlags({
    type: 'object',
    properties: { title: { type: 'string' }, coAuthors: { type: 'array' } },
  });

  const error = Object.assign(
    new ORPCError('BAD_REQUEST', {
      message: 'Invalid input.',
      data: {
        issues: [
          { message: 'Required', path: ['coAuthors', { key: 0 }, 'name'] },
          { message: 'Too long', path: ['title'] },
          { message: 'No such field', path: ['shelf', 'row'] },
          { message: 'Send an object' },
          { path: ['title'] },
        ],
      },
    }),
    { defined: true },
  );

  const result = buildErrorResult(error, isConnectionError, flags.fields);

  expect(result).toStrictEqual({
    kind: 'usage',
    message: 'Invalid input.',
    issues: [
      { flag: '--co-authors', path: [0, 'name'], message: 'Required' },
      { flag: '--title', message: 'Too long' },
      { path: ['shelf', 'row'], message: 'No such field' },
      { message: 'Send an object' },
    ],
  });
});

test('it gives usage with no flag and the whole path for an issue whose first key is a symbol', () => {
  const flags = buildGunshiFlags({ type: 'object', properties: { title: { type: 'string' } } });

  const error = new ORPCError('BAD_REQUEST', {
    message: 'Invalid input.',
    data: { issues: [{ message: 'Too long', path: [{ key: Symbol('section') }, 'title'] }] },
  });

  const result = buildErrorResult(error, isConnectionError, flags.fields);

  expect(result).toStrictEqual({
    kind: 'usage',
    message: 'Invalid input.',
    issues: [{ path: ['Symbol(section)', 'title'], message: 'Too long' }],
  });
});

test.each([
  { name: 'a symbol', key: Symbol('section'), field: 'Symbol(section)' },
  { name: 'a symbol in a segment', key: { key: Symbol('section') }, field: 'Symbol(section)' },
  { name: 'null', key: null, field: 'null' },
  { name: 'true', key: true, field: 'true' },
])(
  'it gives usage with no flag for an issue whose first key is $name and whose text spells a field',
  (row) => {
    const flags = buildGunshiFlags({
      type: 'object',
      properties: { [row.field]: { type: 'string' } },
    });

    const error = new ORPCError('BAD_REQUEST', {
      message: 'Invalid input.',
      data: { issues: [{ message: 'Too long', path: [row.key, 'title'] }] },
    });

    const result = buildErrorResult(error, isConnectionError, flags.fields);

    expect(result).toStrictEqual({
      kind: 'usage',
      message: 'Invalid input.',
      issues: [{ path: [row.field, 'title'], message: 'Too long' }],
    });
  },
);

test('it gives usage with the flag that held the whole input and the whole path of each issue', () => {
  const flags = buildGunshiFlags({
    type: 'object',
    properties: { title: { type: 'string' }, coAuthors: { type: 'array' } },
  });

  const error = new ORPCError('BAD_REQUEST', {
    message: 'Invalid input.',
    data: {
      issues: [
        { message: 'Required', path: ['coAuthors', { key: 0 }, 'name'] },
        { message: 'Too long', path: ['title'] },
        { message: 'Send an object' },
      ],
    },
  });

  const result = buildErrorResult(error, isConnectionError, flags.fields, '--input-file');

  expect(result).toStrictEqual({
    kind: 'usage',
    message: 'Invalid input.',
    issues: [
      { flag: '--input-file', path: ['coAuthors', 0, 'name'], message: 'Required' },
      { flag: '--input-file', path: ['title'], message: 'Too long' },
      { flag: '--input-file', message: 'Send an object' },
    ],
  });
});

test('it gives usage with no issues for a BAD_REQUEST whose data holds none', () => {
  const error = new ORPCError('BAD_REQUEST', { message: 'Invalid input.', data: { issues: [] } });

  const result = buildErrorResult(error, isConnectionError, []);

  expect(result).toStrictEqual({ kind: 'usage', message: 'Invalid input.' });
});

test.each(['UNAUTHORIZED', 'FORBIDDEN', 'NOT_FOUND', 'CONFLICT', 'UNPROCESSABLE_CONTENT'])(
  'it gives refused for an undeclared %s, a code with a 4xx status',
  (code) => {
    const result = buildErrorResult(
      new ORPCError(code, { message: 'Not now.', data: { shelf: 'maps' } }),
      isConnectionError,
      [],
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
    const result = buildErrorResult(
      new ORPCError(code, { message: 'Broken.' }),
      isConnectionError,
      [],
    );

    expect(result).toStrictEqual({ kind: 'bug', message: 'Broken.' });
  },
);

test('it gives bug for a thrown value that is no error', () => {
  const result = buildErrorResult('the shelf fell', isConnectionError, []);

  expect(result).toStrictEqual({ kind: 'bug', message: 'the shelf fell' });
});
