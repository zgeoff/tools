<div align="center">
  <h1>@zgeoff/oxfmt-config</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/oxfmt-config"><img src="https://img.shields.io/npm/v/@zgeoff/oxfmt-config" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**oxfmt-config** applies my formatting and import order rules with [oxfmt](https://oxc.rs/docs/guide/usage/formatter).

## Install

```sh
bun add -d @zgeoff/oxfmt-config oxfmt
```

## Usage

Spread the config module into `oxfmt.config.ts` because oxfmt's JSON config has no `extends`. Add your own ignore patterns.

```ts
import config from '@zgeoff/oxfmt-config';
import { defineConfig } from 'oxfmt';

export default defineConfig({
  ...config,
  ignorePatterns: [...config.ignorePatterns, 'src/routeTree.gen.ts'],
});
```

```sh
bun x oxfmt .
```

## Features

- **Sorted imports:** Oxfmt puts test libraries after side-effect imports and before built-ins,
  packages and relative imports.
- **Ignored files:** Oxfmt skips `bun.lock`, `agents/shared.md` and `AGENTS.md`.
