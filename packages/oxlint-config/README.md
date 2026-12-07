<div align="center">
  <h1>@zgeoff/oxlint-config</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/oxlint-config"><img src="https://img.shields.io/npm/v/@zgeoff/oxlint-config" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/architecture/oxlint-config.md">Documentation</a>
  </p>
</div>

**oxlint-config** is my house [oxlint](https://oxc.rs/docs/guide/usage/linter.html) config: every
category at `error`, and a plugin of `zgeoff/*` rules for the shapes oxlint can't ban on its own.

## Install

```sh
bun add -d @zgeoff/oxlint-config oxlint @stylistic/eslint-plugin
```

Install `@stylistic/eslint-plugin` directly: oxlint resolves it from the project root.

## Usage

Extend it from `.oxlintrc.json`. `extends` takes file paths only, and ignores don't carry over:

```jsonc
{
  "extends": ["./node_modules/@zgeoff/oxlint-config/oxlintrc.json"],
  "ignorePatterns": ["**/node_modules/**", "**/dist/**", "**/*.json"],
}
```

Add `./node_modules/@zgeoff/oxlint-config/react.json` after it in a
[React repo](../../docs/architecture/oxlint-config.md#the-react-overlay).

Run the type-aware rules with
[tsrs](../../docs/architecture/oxlint-config.md#plugins-and-type-aware-rules) installed:

```sh
TSRS_FAST=1 oxlint --type-aware
```

Take only the `zgeoff/*` rules:

```jsonc
{ "jsPlugins": ["@zgeoff/oxlint-config/plugin"] }
```

## Features

- **[No casts](../../docs/architecture/oxlint-config.md#type-assertions):** every `as` but
  `as const` fails, and so does a type claim with no `as`.
- **[No escape hatches](../../docs/architecture/oxlint-config.md#inline-disables):** disabling a
  house rule, `@ts-expect-error` and `@ts-ignore` all fail, and
  [`chex lint-overrides`](../chex/README.md) fails a repo that turns one down.
- **[Quiet comments](../../docs/architecture/oxlint-config.md#zgeoffno-jsdoc-and-zgeoffmax-consecutive-line-comments):**
  no JSDoc, and no more than three line comments in a row.
- **[Code style](../../docs/architecture/oxlint-config-code-style.md):** function verbs, module
  order, file names, no top-level arrows and no `switch`.
- **[Tests that behave](../../docs/architecture/oxlint-config-tests.md):** tests sit beside their
  module, use inline snapshots, and wait on a condition, never a sleep.
- **[Ports](../../docs/architecture/oxlint-config.md#ports):** no `node:` or Bun I/O in `modules/`
  and `libs/`, and no clock, `fetch` or `Bun.spawn` in an app. Test code and `new Date(value)` pass,
  and a repo can exempt a released file from `zgeoff/no-unported-call`.
- **[Boundaries](../../docs/architecture/oxlint-config-import-zones.md):** import zones,
  [feature folders](../../docs/architecture/oxlint-config-feature-folders.md) and
  [seeding rules](../../docs/architecture/oxlint-config-seeding.md), with `require` and CommonJS
  banned.

## Configuration

Every rule runs as it ships. `zgeoff/no-restricted-words` and `zgeoff/import-zones` stay off until
you configure them, as [the config doc](../../docs/architecture/oxlint-config.md#repo-options) says.

## Documentation

The [oxlint-config docs](../../docs/architecture/oxlint-config.md) explain each rule.
