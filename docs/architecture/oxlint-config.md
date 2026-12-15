# @zgeoff/oxlint-config

`@zgeoff/oxlint-config` is the shareable oxlint config of the zgeoff repos, with a bundled JS plugin
of `zgeoff/*` rules for the shapes that no native oxlint rule can express or hold against a repo's
own settings. This doc covers the config's ban on type assertions, its comment rules, its ban on
require functions, its port rules, the React overlay, and `zgeoff/no-restricted-words`. Five more
docs cover the plugin's other rules: [code style](./oxlint-config-code-style.md),
[test files](./oxlint-config-tests.md), [seeding](./oxlint-config-seeding.md),
[import zones](./oxlint-config-import-zones.md) and
[feature folders](./oxlint-config-feature-folders.md). The
[package README](../../packages/oxlint-config/README.md) holds the install and the setup.

The rules that the five docs cover each check one convention. `zgeoff/function-verb` bans the vague
and near-synonym verbs of the shared function-naming rules, `zgeoff/verb-contract` checks the
promise each role-table verb makes, `zgeoff/module-order` keeps a file in the shared module order,
`zgeoff/file-named-for-export` keeps a file named for its main export, `zgeoff/bench-shape` keeps a
benchmark file to one `defineBench` benchmark, `zgeoff/test-beside-module` keeps each test file
beside the module it tests, `zgeoff/import-zones` fails an import that crosses a module boundary the
repo declares, `zgeoff/feature-folders` keeps a package's `src/` in feature folders,
`zgeoff/no-abbreviated-names` reports each abbreviated value name it lists with its full word,
`zgeoff/no-file-snapshot` bans file snapshots, `zgeoff/max-test-timeout` keeps a test's timeout
within its lane's limit, `zgeoff/setup-test-only` keeps a test file's module level to `setupTest()`
and its tests, and `zgeoff/no-class` bans every class but a custom error.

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

## Type assertions

`typescript/consistent-type-assertions` runs with `assertionStyle: "never"`, so every type assertion
fails: `x as T`, `<T>x` and `x as unknown as T`. `as const` and `satisfies` pass, because neither
claims a type the checker cannot prove. `typescript/no-unsafe-type-assertion` is off, because the
ban reports every assertion that rule checks.

Replace an assertion with a type guard, a type annotation, `satisfies`, a schema parse or a typed
helper from `@zgeoff/std`. A type assertion lives only in the `@zgeoff/std` helpers for brands,
phantom types and generic objects, and the tools repo alone turns the rule off, for the files of
those helpers. Every other file refuses an assertion, with no override. A disable comment cannot
keep an assertion, because [`zgeoff/no-rule-disable`](#inline-disables) refuses it.

`zgeoff/no-unknown-overload` reports an overload set whose implementation signature returns
`unknown` or `any` while an overload states another return type. Such a set claims a type that the
body never proves, which an assertion would do in the open. Write one honestly typed signature, or
call a `@zgeoff/std` helper. oxlint and typescript-eslint hold no rule that compares an
implementation's return type with its overloads'. The rule reads function declarations, exported and
default-exported ones, nested ones, and class methods.

`zgeoff/no-hidden-cast` reports a claim of a type that has no `as` for the ban to see:

- a type argument on a `sql` tagged template, such as Kysely's `sql<T>`;
- a call to Kysely's `$castTo()`, `$narrowType()` or `$assertType()`;
- a type argument on a `query()` or `prepare()` call, such as bun:sqlite's;
- a type argument on Pulumi `Config`'s `getObject()`, `requireObject()`, `getSecretObject()` or
  `requireSecretObject()`.

The rule needs no type information, so it matches by name: a method of another library with the same
name and a type argument is reported too. Read such a value as `unknown` and parse it with zod, or
query through Kysely over declared table types.

Every repo runs the assertion ban and `zgeoff/no-hidden-cast` as this config ships them.
`zgeoff/no-comment-rule-override` reports a `.oxlintrc*.json` that sets either rule under any plugin
prefix, with one exception: in the tools repo, an override whose `files` list only the `@zgeoff/std`
helper files may turn `typescript/consistent-type-assertions` off. `chex lint-overrides` keeps the
same exception, and a test holds the two lists of helper files equal.

## Inline disables

`zgeoff/no-rule-disable` reports each inline directive, `oxlint-disable`, `oxlint-disable-line` and
`oxlint-disable-next-line`, and the `eslint-` forms, in a line or a block comment, that:

- names a rule that starts with `zgeoff/`, or `consistent-type-assertions` or `ban-ts-comment` under
  any plugin prefix, such as `typescript/` or `@typescript-eslint/`, or with none;
- names no rule, since a bare disable turns every rule off.

The rule reads a directive the way oxlint does: the rule names end at the first `--`, with or
without a space before it, and at the first word that starts with `-`. A directive that names only
other rules passes. The report sits at the first line of the file, because oxlint hides a report
that sits on the lines a block-comment disable covers, and the message gives the line of the
comment.

The message tells the agent to fix the code. For a rule with an exemption option, it names the
option: `allowedKeys` of `zgeoff/no-abbreviated-names`, `loaderFiles` of
`zgeoff/file-named-for-export`, `allow` of `zgeoff/no-domain-io`, `ignore` of
`zgeoff/no-unported-call`, and `exemptNames` of `zgeoff/function-verb` and `zgeoff/verb-contract`.
For `zgeoff/max-test-timeout`, it names the causes in the "Slow tests" section of the testing skill,
and a rewrite or split of the test. For `zgeoff/import-zones`, it names the `ignore` option of the
entry that reports. For every other rule, it names no exemption, since none exists. No `zgeoff/*`
rule message suggests an override or any other way to switch the rule off.

oxlint has no built-in for the disable half: it has no `eslint-comments` plugin and no
`no-restricted-disable` rule, and its `options` take no `noInlineConfig`. The built-in
`typescript/ban-ts-comment` covers the TypeScript directives. The shared config sets it to refuse
`@ts-expect-error`, `@ts-ignore` and `@ts-nocheck` outright, with no description allowed. A type
test states its expectation with `expectTypeOf` from `bun:test`, such as
`expectTypeOf<Value>().not.toExtend<Target>()`.

`zgeoff/no-comment-rule-override` locks `zgeoff/no-rule-disable` and `ban-ts-comment` beside the
comment and type-assertion rules, so a repo config cannot turn either off. It reads every
`.oxlintrc*.json` in the repo, in any folder below the root, as parsed JSON, so an escaped key such
as `\u0074ypescript/ban-ts-comment` counts.

## Repo options

A repo sets a rule's options, such as `loaderFiles`, `exemptNames` or `lanes`, in the root `rules`
of its config or in an override, and the option takes effect in both places. The shared config sets
only `max-consecutive-line-comments` with an option, so it never replaces a repo's options. A test
in `oxlintrc.test.ts` runs oxlint over a repo that extends the shared config for each option.

## Refused settings

A repo config may not switch off or weaken a house rule. `chex lint-overrides` reads these configs
as `HEAD` holds them:

- every `.oxlintrc*.json` or `.oxlintrc*.jsonc` at any depth;
- the file that a symlinked config points at;
- each relative `extends` target;
- each file that a `package.json` script passes to oxlint with `-c` or `--config`.

It fails a config it cannot read from `HEAD`. It also fails an `oxlint.config.*` file, since it
reads only JSON. It reports each setting in `rules` or in any `overrides[].rules` that sets one of
these rules to `off`, `warn`, `allow`, `0` or `1`, as a string, a number, or the first element of an
array:

- every `zgeoff/*` rule;
- `consistent-type-assertions` and `ban-ts-comment`, under any plugin prefix or none.

Each report gives the file, the line and the rule, and tells the agent to fix the code, or to use
the rule's exemption option where it has one. The check has the one exception that
[Type assertions](#type-assertions) names. The `chex-lint-overrides` job of the
[pre-push baseline](./pre-push-baseline.md) runs it, and the shared `bun-checks.yml` workflow runs
it on each pull request and push. Fix a slow test by rewriting or splitting it until each test
finishes within its lane's limit. No setting exempts a slow test.

## `zgeoff/no-jsdoc` and `zgeoff/max-consecutive-line-comments`

A comment holds only what neither the code, a type, a test name, nor the subsystem doc can hold: the
reason a line does the non-obvious thing. `no-jsdoc` reports every `/** … */` block (inline
`@type`/`@lends` casts exempt). `max-consecutive-line-comments` reports a run of own-line `//`
comments longer than `max` (default 3); tool directives (`oxlint-`, `eslint-`, `@ts-`, …) neither
count nor join the prose around them. Neither rule fixes: a deleted comment is a decision, not a
whitespace change.

Every repo runs both rules as this config ships them. `zgeoff/no-comment-rule-override` reports a
`.oxlintrc*.json` that sets either rule, once per lint run, so a repo cannot turn them off or loosen
`max`.

## Require functions

A module loads another module through `import`, because a require function loads a module that the
import rules never see: `import/no-cycle`, `zgeoff/import-zones` and a repo's
`no-restricted-imports` all read import declarations only. `zgeoff/no-require` reports each read of
the `require` global and each `createRequire` from `node:module` or `module`, whether imported by
name, or read or destructured off a default or namespace import. `import/no-commonjs` reports
`module.exports` and `exports`.

The ban is a plugin rule rather than options of `no-restricted-imports` and `no-restricted-globals`,
because oxlint replaces a rule's options when a repo config or an override sets the rule again. A
repo that restricts its own imports would drop the shared ban without a warning.

## Ports

Put every outside system, the clock included, behind a port, and build each real adapter only in the
composition root of an app or a service, as the architecture skill says. Two rules enforce that
layout, and both judge a file by its path below the repo root, the nearest folder that holds `.git`.
Neither rule judges test code: a test file by the name that rig runs, `.test.` or `.spec.` before a
`.ts`, `.tsx`, `.js` or `.jsx` extension, after a `.` or a `_`, lane suites included, or a file in a
`test-utils/` folder at any depth.

`zgeoff/no-domain-io` keeps the production code of `modules/` and `libs/` free of I/O. It skips a
`.d.ts` file, which runs no code. It reports:

- a value import, a re-export, an `import x = require()` or a static `import()` of a `node:` I/O
  module, with or without the prefix: `child_process`, `cluster`, `dgram`, `dns`, `fs`, `http`,
  `http2`, `https`, `inspector`, `net`, `os`, `perf_hooks`, `process`, `readline`, `repl`, `tls`,
  `trace_events`, `v8`, `wasi` and `worker_threads`, their `/promises` subpaths, and `node:sqlite`;
- a value import of `bun:sqlite` or `bun:ffi`. `bun:test` passes;
- every value read of `fetch`, `process` and `Date`, bare, or read or destructured off `globalThis`,
  `global`, `self` or `window`, or off a `const` that copies one of them, as in
  `const root = globalThis`. A `Date` that a function returns or an object holds stays unseen, and
  so does a `let` or `var` alias. `new Date(value)` with one plain argument or more passes.
  `new Date()` with none, or with only spread arguments, reports, because a spread can be empty.
  Every other read of `Date` reports too, but `Date.parse` and `Date.UTC` compute from their
  arguments and read no clock, so they pass. An assignment to the global is no read;
- a member of `Bun` or an export of `bun` that does I/O, acts on the whole process, uses the system
  clock or draws on system randomness, read off the `Bun` global, imported, re-exported, or read off
  a namespace, default, `import x = require()` or `await import()` of `bun`. The list of these
  names, checked against the keys of `Bun` in Bun 1.4.3, is in
  [`pick-bun-category.js`](../../packages/oxlint-config/pick-bun-category.js). Every other member
  passes, such as `Bun.hash`, `Bun.Glob` or a member a later Bun adds;
- `Bun` or a namespace of `bun` used whole, such as passed on, exported or read by a computed key, a
  dynamic `import('bun')` that no `await` reads, and `export * from 'bun'`, because the rule can't
  tell which member runs.

Any other builtin passes, such as `node:path`, and so does `node:crypto`, its random sources
included. A type passes too, such as `at: Date`, `typeof fetch` or
`import type { Stats } from 'node:fs'`, so a port can name the type of the global it takes.

`zgeoff/no-unported-call` judges every file under the top-level `apps/` and `services/` folders. It
reports:

- `Date.now`, read or called, through destructuring and `!` too, and `new Date` with no argument,
  with or without parentheses, or with only spread arguments. A `Date()` call reports whatever its
  arguments, since it returns the current time as a string. `new Date(value)` and every other `Date`
  member pass;
- every value read of the global `fetch`, a call or a value passed on, through the global objects as
  above;
- `Bun.spawn`, `Bun.spawnSync` and `Bun.$`, read off `Bun`, imported or re-exported by name from
  `bun`, or read off a namespace, default or `await import()` of `bun`.

The rule leaves these files alone:

- the entry point of an app or a service: `main.ts`, `main.tsx` or a `start-<name>.ts` or
  `start-<name>.tsx` file, with no dot in `<name>`, directly in `apps/<app>/src/` or
  `services/<service>/src/`. `main.ts` reads the environment and calls `start<Name>(deps)`, and the
  start file is the composition root that builds the adapters;
- a file in the `e2e/` or `evals/` folder of an app or in a `-e2e` package, as
  [`zgeoff/test-beside-module`](./oxlint-config-tests.md#zgeofftest-beside-module) finds them;
- a file that a glob in the rule's `ignore` option matches.

Neither rule reads the top-level `adapters/` folder, which is the home of these calls, or a file
outside the five layout folders `apps/`, `services/`, `modules/`, `adapters/` and `libs/`, such as
`packages/` or `scripts/`. A repo with another layout passes until it moves to this one. Each
message tells the agent which port to call in place of the read.

When a call reaches nothing outside the module, add the name that its `zgeoff/no-domain-io` report
gives, such as `Bun.file`, `Date.now`, `process.env`, `fetch` or `node:os`, to the rule's `allow`
option in `.oxlintrc.json`, with a comment that gives the reason:

```jsonc
{
  "rules": {
    // process.nextTick only queues a callback
    "zgeoff/no-domain-io": ["error", { "allow": ["process.nextTick"] }],
  },
}
```

A name matches whole, so `Date.prototype` leaves `Date.now` reported.

`zgeoff/no-unported-call` exempts no call by name. Move the call behind a port, or into an adapter
or the entry point. For a released file that can never change, such as a shipped database migration,
add a glob for the file to the rule's `ignore` option, with a comment that gives the reason:

```jsonc
{
  "rules": {
    // a released migration never changes
    "zgeoff/no-unported-call": ["error", { "ignore": ["services/api/src/migrations/013-*.ts"] }],
  },
}
```

The rule matches each glob against the file's path below the repo root, with `/` between folders.
`*` matches within one folder name or file name, and `**` matches across folders.
`zgeoff/no-domain-io` has no such option.

**Why:** both rules are plugin rules, though `no-restricted-imports`, `no-restricted-globals` and
`no-restricted-properties` could list the same names. oxlint replaces a rule's options when a repo
config or a later override sets the rule again, so a shared override for `modules/**` would drop a
repo's own root ban on another global, and a repo override that restricts one more import would drop
the shared ban. `chex lint-overrides` also refuses a repo config that turns off a `zgeoff/*` rule,
and lets one turn off any `no-restricted-*` rule.

## The React overlay

`react.json` is a second config that a repo with React extends after the base config. It turns on
oxlint's `react` plugin and turns off three of its rules: `react/react-in-jsx-scope`, which the JSX
runtime of React 17 and later makes wrong, `react/jsx-props-no-spreading` and `react/jsx-max-depth`.

```jsonc
{
  "extends": [
    "./node_modules/@zgeoff/oxlint-config/oxlintrc.json",
    "./node_modules/@zgeoff/oxlint-config/react.json",
  ],
}
```

oxlint takes no `extends` inside `overrides`, so the overlay applies to the whole repo.

## `zgeoff/no-restricted-words`

Off unless a repo configures it. The `words` option lists the words to keep out of the text of a
file: string literals, template text and comments. A word matches whole and without case, so `imp`
reports `'IMP daemon'` and `'imp-e2e'` but not `'impl'` or `'imp_name'`. Identifiers are code, not
text, and the rule never reads them. Turn the rule on in an `overrides` entry for the paths that
must keep the words out, since a repo config may not turn a `zgeoff/*` rule off:

```jsonc
{
  "overrides": [
    {
      "files": ["packages/billing/**"],
      "rules": { "zgeoff/no-restricted-words": ["error", { "words": ["imp", "impd"] }] },
    },
  ],
}
```
