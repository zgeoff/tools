# @zgeoff/oxlint-config

`@zgeoff/oxlint-config` is the shareable oxlint config of the zgeoff repos, with a bundled JS plugin
of `zgeoff/*` rules for the shapes that no native oxlint rule can express. This doc covers the
config's ban on type assertions, its comment rules, its ban on require functions, the React overlay,
and `zgeoff/no-restricted-words`. Five more docs cover the plugin's other rules:
[code style](./oxlint-config-code-style.md), [test files](./oxlint-config-tests.md),
[seeding](./oxlint-config-seeding.md), [import zones](./oxlint-config-import-zones.md) and
[feature folders](./oxlint-config-feature-folders.md). The
[package README](../../packages/oxlint-config/README.md) holds the install and the setup.

The plugin's other rules each check one convention. `zgeoff/function-verb` bans the vague and
near-synonym verbs of the shared function-naming rules, `zgeoff/verb-contract` checks the promise
each role-table verb makes, `zgeoff/module-order` keeps a file in the shared module order,
`zgeoff/file-named-for-export` keeps a file named for its main export, `zgeoff/bench-shape` keeps a
benchmark file to one `defineBench` benchmark, `zgeoff/test-beside-module` keeps each test file
beside the module it tests, `zgeoff/import-zones` fails an import that crosses a module boundary the
repo declares, `zgeoff/feature-folders` keeps a package's `src/` in feature folders,
`zgeoff/no-restricted-words` keeps the words in its `words` option out of a path's text,
`zgeoff/no-abbreviated-names` reports each abbreviated value name it lists with its full word,
`zgeoff/no-file-snapshot` bans file snapshots, `zgeoff/setup-test-only` keeps a test file's module
level to `setupTest()` and its tests, and `zgeoff/no-class` bans every class but a custom error.

## Type assertions

`typescript/consistent-type-assertions` runs with `assertionStyle: "never"`, so every type assertion
fails: `x as T`, `<T>x` and `x as unknown as T`. `as const` and `satisfies` pass, because neither
claims a type the checker cannot prove. `typescript/no-unsafe-type-assertion` is off, because the
ban reports every assertion that rule checks.

Replace an assertion with a type guard, a type annotation, `satisfies`, or a typed helper from
`@zgeoff/std`. Where none of those works inside a generic, write an overload: the exported signature
states the precise type, and the implementation signature takes and returns `unknown` or a wide
type, so the file holds no assertion. A disable comment cannot keep an assertion, because
[`zgeoff/no-rule-disable`](#inline-disables) refuses it.

`zgeoff/no-hidden-cast` reports a claim of a type that has no `as` for the ban to see:

- a type argument on a `sql` tagged template, such as Kysely's `sql<T>`;
- a call to Kysely's `$castTo()`, `$narrowType()` or `$assertType()`;
- a type argument on a `query()` or `prepare()` call, such as bun:sqlite's;
- a type argument on Pulumi `Config`'s `getObject()`, `requireObject()`, `getSecretObject()` or
  `requireSecretObject()`.

The rule needs no type information, so it matches by name: a method of another library with the same
name and a type argument is reported too. Read such a value as `unknown` and parse it with zod, or
query through Kysely over declared table types.

Every repo runs both rules as this config ships them. `zgeoff/no-comment-rule-override` reports a
`.oxlintrc*.json` that sets either rule under any plugin prefix.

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
`zgeoff/verb-contract`. For `zgeoff/max-test-timeout`, it names an override in the repo's
`.oxlintrc.json` with a comment that gives `floor:` and the evidence. For a rule that
`zgeoff/no-comment-rule-override` locks, it names no exemption, since none exists. For any other
rule, it names an override of the rule for the file in the repo's `.oxlintrc.json`, with a comment
that gives the reason.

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
text, and the rule never reads them. Scope the rule to a path with `overrides`, and turn it off for
the paths that may name the words:

```jsonc
{
  "rules": {
    "zgeoff/no-restricted-words": ["error", { "words": ["imp", "impd"] }],
  },
  "overrides": [
    { "files": ["packages/execution/**"], "rules": { "zgeoff/no-restricted-words": "off" } },
  ],
}
```
