<div align="center">
  <h1>@zgeoff/oxlint-config</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/oxlint-config"><img src="https://img.shields.io/npm/v/@zgeoff/oxlint-config" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>
</div>

Extend **oxlint-config** to set five [Oxlint](https://oxc.rs/docs/guide/usage/linter.html) categories
to `error` and enable `zgeoff/*` rules.

## Install

```sh
bun add -d @zgeoff/oxlint-config oxlint @stylistic/eslint-plugin
```

Install `@stylistic/eslint-plugin` directly because Oxlint resolves it from the project root.

## Usage

In `.oxlintrc.json`, use only file paths in `extends` and set your own `ignorePatterns`.

```jsonc
{
  "extends": ["./node_modules/@zgeoff/oxlint-config/oxlintrc.json"],
  "ignorePatterns": ["**/node_modules/**", "**/dist/**", "**/*.json"],
}
```

In a React repo, add `./node_modules/@zgeoff/oxlint-config/react.json` after the shared config in
`extends`.

In `oxlint.config.ts`, parse `@zgeoff/oxlint-config/oxlintrc.json` as JSONC and add the object to
`extends`.

Install tsrs before you run the type-aware rules.

```sh
TSRS_FAST=1 oxlint --type-aware
```

When you extend the shared config, Oxlint loads the plugin and enables `zgeoff/*` rules. To use the
plugin separately, load it and set `rules`.

```jsonc
{ "jsPlugins": ["@zgeoff/oxlint-config/plugin"] }
```

## Features

- **Type assertions:** use `as` only in `as const`. Oxlint also rejects type claims written without
  `as`.
- **Rule overrides:** keep house rules enabled and avoid `@ts-expect-error` and `@ts-ignore`.
  [`chex lint-overrides`](../chex/README.md) fails if you lower a house rule's severity.
- **Comments:** write at most three consecutive line comments. Oxlint rejects JSDoc.
- **Code style:** follow the rules for function verbs, module order and file names. Oxlint rejects
  top-level arrows and `switch`.
- **Tests:** put tests beside their module, use inline snapshots and wait for a condition. Oxlint
  rejects sleeps in tests.
- **Ports:** keep `node:` and Bun I/O out of `modules/` and `libs/`, and keep clock access, `fetch`
  and `Bun.spawn` out of app code. You can use the restricted imports and calls in test code.
  You can use `new Date(value)` and exempt a released file from `zgeoff/no-unported-call`.
- **Boundaries:** follow the rules for import zones, feature folders and seeding. Oxlint rejects
  `require` and CommonJS.

## Configuration

Set options for `zgeoff/no-restricted-words` and `zgeoff/import-zones` when you enable them.

## Documentation

Find the house rules in the [plugin source](./plugin.js) and learn how to configure them in the
[Oxlint configuration guide](https://oxc.rs/docs/guide/usage/linter/config).
