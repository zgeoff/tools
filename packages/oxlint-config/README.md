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

Shareable [oxlint](https://oxc.rs/docs/guide/usage/linter.html) config: every category at `error`,
restriction-rule cherry-picks, comment-style enforcement via `@stylistic`, and a bundled JS plugin
(`zgeoff/*` rules) banning shapes no native oxlint rule can express — top-level arrows, nested
function declarations, bare named exports, destructured and inline-typed parameters, ternary and
await arguments, awaits hidden inside a control-flow condition or a `&&`/`||`/`??` chain, every
`switch` statement, every JSDoc block, any run of more than three line comments, a type claim with
no `as`, and a repo config that loosens a comment rule or a type-assertion rule.

## Install

```sh
bun add -d @zgeoff/oxlint-config oxlint @stylistic/eslint-plugin
```

Extend it from `.oxlintrc.json` — `extends` resolves file paths only, so point at the file inside
`node_modules`:

```jsonc
{
  "extends": ["./node_modules/@zgeoff/oxlint-config/oxlintrc.json"],
  // ignorePatterns don't propagate through extends — each consumer declares
  // its own (oxlint also honors .gitignore)
  "ignorePatterns": ["**/node_modules/**", "**/dist/**", "**/*.json"],
}
```

Or import the config object in `oxlint.config.ts`:

```ts
import config from '@zgeoff/oxlint-config';
```

A repo with React extends `react.json` after the base config, as
[the React overlay](../../docs/architecture/oxlint-config.md#the-react-overlay) shows.

A config that wants only the `zgeoff/*` rules loads `@zgeoff/oxlint-config/plugin`.

## Plugins and type-aware rules

- The config enables the `typescript`, `unicorn`, `oxc`, `import`, and `promise` plugins and loads
  `@stylistic/eslint-plugin` through `jsPlugins`. oxlint resolves `jsPlugins` specifiers from the
  project root, not from the config file that names them — so `@stylistic/eslint-plugin` must be a
  direct dependency of the consuming project. Hoisting package managers (bun's default linker, npm)
  resolve it transitively anyway, but isolated layouts (pnpm, `bun install --linker isolated`) fail
  with `Cannot find module '@stylistic/eslint-plugin'` unless it's installed directly.
- Type-aware rules activate under `oxlint --type-aware`, which needs a type-aware backend: install
  `oxlint-tsgolint`, or install `tsrs`, whose `tsrs-lint` binary oxlint 1.92.0 and later finds on
  its own. Set `TSRS_FAST=1` to run it in tsrs's fast mode. The config works without a backend.

## Rules

- Type assertions: every `as` other than `as const` fails, and `zgeoff/no-hidden-cast` reports a
  type claim with no `as`. See
  [type assertions](../../docs/architecture/oxlint-config.md#type-assertions).
- Inline disables: a disable of a house rule, `@ts-expect-error`, `@ts-ignore` and `@ts-nocheck`
  fail. See [inline disables](../../docs/architecture/oxlint-config.md#inline-disables).
- Comments: `zgeoff/no-jsdoc` and `zgeoff/max-consecutive-line-comments` keep comments to the reason
  for a line. See
  [the comment rules](../../docs/architecture/oxlint-config.md#zgeoffno-jsdoc-and-zgeoffmax-consecutive-line-comments).
- Code style: function verbs, verb contracts, module order, file names, abbreviated names and
  classes. See [code-style rules](../../docs/architecture/oxlint-config-code-style.md).
- Test files: a test sits beside its module, except a storyboard suite; it holds only `setupTest()`
  and its tests, uses inline snapshots, keeps each timeout within its lane's limit, and waits on a
  condition, never a sleep. See [test-file rules](../../docs/architecture/oxlint-config-tests.md).
- Seeding: test code writes database rows only where the testing skill's seeding rules allow, and
  each seed has a test beside it. See
  [seeding rules](../../docs/architecture/oxlint-config-seeding.md).
- Require functions: `zgeoff/no-require` and `import/no-commonjs` ban `require` and CommonJS. See
  [require functions](../../docs/architecture/oxlint-config.md#require-functions).
- Ports: `zgeoff/no-domain-io` and `zgeoff/no-unported-call` keep I/O and the system clock behind a
  port. See [ports](../../docs/architecture/oxlint-config.md#ports).
- Import boundaries: `zgeoff/import-zones` fails an import that crosses a declared zone boundary.
  See [import zones](../../docs/architecture/oxlint-config-import-zones.md).
- Feature folders: `zgeoff/feature-folders` caps the loose modules at the root of a package's
  `src/`, and keeps shared code in `src/utils/`. See
  [feature folders](../../docs/architecture/oxlint-config-feature-folders.md).

## Configuration

Every rule runs as the config ships it, and `chex lint-overrides` fails any setting that turns a
`zgeoff/*` rule off or down. `zgeoff/no-restricted-words` and `zgeoff/import-zones` stay off until a
repo configures them; [the config overview](../../docs/architecture/oxlint-config.md) holds their
options.

## Documentation

The [oxlint-config docs](../../docs/architecture/oxlint-config.md) explain each rule.
