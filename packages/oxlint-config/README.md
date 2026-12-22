<div align="center">
  <h1>@zgeoff/oxlint-config</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/oxlint-config"><img src="https://img.shields.io/npm/v/@zgeoff/oxlint-config" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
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

In `.oxlintrc.json`, use only file paths in `extends` and set your own `ignorePatterns`.

```jsonc
{
  "extends": ["./node_modules/@zgeoff/oxlint-config/oxlintrc.json"],
  "ignorePatterns": ["**/node_modules/**", "**/dist/**", "**/*.json"],
}
```

Add `./node_modules/@zgeoff/oxlint-config/react.json` after it in a React repo.

In `oxlint.config.ts`, parse `@zgeoff/oxlint-config/oxlintrc.json` as JSONC and add the object to
`extends`.

Run the type-aware rules with tsrs installed:

```sh
TSRS_FAST=1 oxlint --type-aware
```

When you extend the config, oxlint loads the `zgeoff/*` plugin and runs its rules.
`zgeoff/no-restricted-words` and `zgeoff/import-zones` stay off until you enable them, as
[Configuration](#configuration) says.

To use single rules without the config, load the plugin alone, then enable the rules you want in
`rules`.

```jsonc
{ "jsPlugins": ["@zgeoff/oxlint-config/plugin"] }
```

When you enable `zgeoff/test-shape`, enable `zgeoff/no-void` too. Only `zgeoff/no-void` reports
`void expect(promise).resolves…`, an assertion that can fail after its test passes.

## Features

- **No casts:** every `as` but `as const` fails, and so does a type claim with no `as`.
- **No escape hatches:** disabling a house rule, `@ts-expect-error` and `@ts-ignore` all fail, and
  [`chex lint-overrides`](../chex/README.md) fails a repo that turns one down.
- **Quiet comments:** no JSDoc, and no more than three line comments in a row.
- **Code style:** function verbs, module order, file names, no top-level arrows and no `switch`.
- **Tests that behave:** tests sit beside their module, use inline snapshots, and wait on a
  condition, never a sleep.
- **Ports:** restrict direct I/O in `modules/` and `libs/` and direct clock, fetch and spawn calls
  in `apps/`, `services/` and `plugins/` outside their entry points: `src/main.ts` or
  `src/start-*.ts` for an app or a service, `src/index.ts` for a plugin. Test code,
  `new Date(value)` and everything under the top-level `testing/` folder pass. You can exempt a
  released file from `zgeoff/no-unported-call`.
- **Async failures:** `zgeoff/no-then-rejection-handler` reports a `.then` with two handlers. In a
  test, assert a rejection with `await expect(promise).rejects…`. Everywhere else, use
  `toSettledResult` from `@zgeoff/std`. `promise/prefer-catch` is off because `.catch()` also
  catches a throw in the success handler.
- **[Background work](../../docs/design/background-work.md):** `zgeoff/no-void` reports every `void`
  expression, and an `expect` chain passed to `ignoreRejection`. `no-floating-promises` still
  accepts a bare call to a TanStack function on its list, such as `queryClient.invalidateQueries()`.
- **Boundaries:** import zones, feature folders and seeding rules, with `require` and CommonJS
  banned.

## Configuration

Set options for `zgeoff/no-restricted-words` and `zgeoff/import-zones` when you enable them.

To keep the private `testing/` packages out of production code, add a zone and an edge to
`zgeoff/import-zones` in your own config. Follow
[Keeping `testing/` out of production](../../docs/guides/testing-folder.md).

## Documentation

Find the house rules in the [plugin source](./plugin.js) and learn how to configure them in the
[Oxlint configuration guide](https://oxc.rs/docs/guide/usage/linter/config).
