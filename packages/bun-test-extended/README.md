<div align="center">
  <h1>@zgeoff/bun-test-extended</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/bun-test-extended"><img src="https://img.shields.io/npm/v/@zgeoff/bun-test-extended" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**bun-test-extended** adds the [jest-extended](https://jest-extended.jestcommunity.dev/) matchers to
`bun test` and preserves their failure messages.

If you register jest-extended directly, a failed assertion can throw
`Expected this to be instanceof ExpectMatcherUtils`. The package wraps each matcher so Bun can
show the matcher's failure message.

## Install

```sh
bun add -d @zgeoff/bun-test-extended @types/bun
```

```toml
# bunfig.toml
[test]
preload = ["@zgeoff/bun-test-extended"]
```

```jsonc
// tsconfig.json
{ "compilerOptions": { "types": ["bun", "@zgeoff/bun-test-extended"], "skipLibCheck": true } }
```

## Usage

```ts
import { expect, test } from 'bun:test';

test('it checks the last error on parked jobs', () => {
  const parked = [{ lastError: 'refused' }];

  expect(['timeout', 'refused']).toIncludeAllMembers(['refused']);
  expect({ attempts: 4 }).toStrictEqual({ attempts: expect.toBeEven() });
  expect(parked).toSatisfyAll<{ lastError?: string }>((job) => job.lastError !== undefined);
});
```

## Features

- **Failure messages:** Bun shows the message from the failed matcher.
- **Type checking:** The types add only the matchers Bun lacks, so TypeScript catches misspelt
  matcher names.
- **Awaitable:** In TypeScript, `toResolve` and `toReject` have the return type `Promise<void>`.
- **Lint rules:** `expect.any(String)` and Bun's other asymmetric matchers return `never`, so you
  can write `{ id: expect.any(String) }` without triggering any `no-unsafe-*` rules.

You get the types for `expect().pass()` and `expect().fail()` from Bun.
