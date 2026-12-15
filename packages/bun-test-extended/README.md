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

**bun-test-extended** gives `bun test` the [jest-extended](https://jest-extended.jestcommunity.dev/)
matchers, with failure messages that work.

Register jest-extended on Bun by hand, and every failing assertion crashes with
`Expected this to be instanceof ExpectMatcherUtils` in place of a diff. This package wraps each
matcher so it prints the diff.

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

- **Real diffs:** a failing matcher prints what it expected and what it got.
- **No typos:** the types add only the matchers Bun lacks, so a misspelt matcher fails the type
  check.
- **Awaitable:** In TypeScript, `toResolve` and `toReject` have the return type `Promise<void>`.
- **Lint-friendly:** `expect.any(String)` and Bun's other asymmetric matchers return `never`, so
  `{ id: expect.any(String) }` trips no `no-unsafe-*` rule.

You get the types for `expect().pass()` and `expect().fail()` from Bun.
