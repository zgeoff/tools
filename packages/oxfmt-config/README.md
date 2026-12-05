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

**oxfmt-config** is my house style for [oxfmt](https://oxc.rs/docs/guide/usage/formatter), import
order included.

## Install

```sh
bun add -d @zgeoff/oxfmt-config oxfmt
```

## Usage

oxfmt's JSON config has no `extends`, so the config ships as a module. Spread it into
`oxfmt.config.ts`, and add your own ignores:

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

- **Sorted imports:** test libraries first, then builtins, packages and relative imports.
- **Hands off synced files:** skips `agents/shared.md` and `AGENTS.md`, which repo-sync owns.
