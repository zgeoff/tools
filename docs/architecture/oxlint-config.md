# @zgeoff/oxlint-config

`@zgeoff/oxlint-config` is the shareable oxlint config of the zgeoff repos, with a bundled JS plugin
of `zgeoff/*` rules for the shapes that no native oxlint rule can express or hold against a repo's
own settings. This doc covers the config's ban on type assertions, its comment rules, its ban on
require functions, the React overlay, and `zgeoff/no-restricted-words`. Five more docs cover the
plugin's other rules: [code style](./oxlint-config-code-style.md),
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
comment. The message tells the agent to fix the code. For a rule with an exemption option, it names
the option: `allowedKeys` of `zgeoff/no-abbreviated-names`, `loaderFiles` of
`zgeoff/file-named-for-export`, and `exemptNames` of `zgeoff/function-verb` and
`zgeoff/verb-contract`. For `zgeoff/max-test-timeout`, it names the causes in the "Slow tests"
section of the testing skill, and a rewrite or split of the test. For `zgeoff/import-zones`, it
names the `ignore` option of the entry that reports. For every other rule, it names no exemption,
since none exists. No `zgeoff/*` rule message suggests an override or any other way to switch the
rule off.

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
