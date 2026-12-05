<div align="center">
  <h1>@zgeoff/tsconfig</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/tsconfig"><img src="https://img.shields.io/npm/v/@zgeoff/tsconfig" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**tsconfig** is strict TypeScript for Bun, with nothing left to set but your paths.

## Install

```sh
bun add -d @zgeoff/tsconfig typescript
```

## Usage

Extend the base for a CLI, a service or a library:

```jsonc
{
  "extends": "@zgeoff/tsconfig/base.json",
  "compilerOptions": { "types": ["bun"] },
  "include": ["src/**/*.ts"],
}
```

Extend the React config for a React app or library:

```jsonc
{
  "extends": "@zgeoff/tsconfig/react.json",
  "include": ["src/**/*.ts", "src/**/*.tsx"],
}
```

Keep `include`, `exclude`, `rootDir` and `types` in your own config. TypeScript resolves them from
the file that sets them.

## Features

- **[Strictest](https://github.com/tsconfig/bases):** both configs extend `@tsconfig/strictest`.
- **Type-check only:** `noEmit`, with `module: Preserve` and `moduleResolution: bundler`, because
  Bun or a bundler runs the code.
- **React ready:** `react.json` adds the DOM libs and the automatic JSX runtime.
