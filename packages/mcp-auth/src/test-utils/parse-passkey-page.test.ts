import { expect, expectTypeOf, test } from 'bun:test';
import type { buildStubAuthenticator } from '@zgeoff/mcp-auth/testing';
import { parsePasskeyPage } from '@zgeoff/mcp-auth/testing';

test('it reads the request options of a sign-in page', () => {
  const page = parsePasskeyPage(
    '<p>x</p><script type="application/json" id="mcp-auth-passkey">{"mode":"get","options":{"challenge":"Y2g","rpId":"app.example","timeout":1}}</script>',
  );

  expect(page).toStrictEqual({ mode: 'get', options: { challenge: 'Y2g', rpId: 'app.example' } });
});

test('it reads the creation options of an enrollment page', () => {
  const page = parsePasskeyPage(
    '<script type="application/json" id="mcp-auth-passkey">{"mode":"create","options":{"challenge":"Y2g","rp":{"id":"app.example","name":"app"},"user":{"id":"b3du"}}}</script>',
  );

  expect(page).toStrictEqual({
    mode: 'create',
    options: { challenge: 'Y2g', rp: { id: 'app.example' }, user: { id: 'b3du' } },
  });
});

test('it throws on a page with no passkey ceremony', () => {
  expect(() => parsePasskeyPage('<p>no passkey</p>')).toThrow('holds no passkey ceremony');
});

test('it throws on a ceremony of neither kind', () => {
  expect(() =>
    parsePasskeyPage(
      '<script type="application/json" id="mcp-auth-passkey">{"mode":"other","options":{}}</script>',
    ),
  ).toThrow();
});

test('it types the options of each kind of page for the stub authenticator', () => {
  type Page = ReturnType<typeof parsePasskeyPage>;

  type Authenticator = ReturnType<typeof buildStubAuthenticator>;

  expectTypeOf<Extract<Page, { mode: 'create' }>['options']>().toExtend<
    Parameters<Authenticator['create']>[0]
  >();

  expectTypeOf<Extract<Page, { mode: 'get' }>['options']>().toExtend<
    Parameters<Authenticator['signAssertion']>[0]
  >();
});
