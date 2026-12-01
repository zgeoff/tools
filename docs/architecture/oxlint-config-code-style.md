# oxlint-config code-style rules

Seven rules of the `zgeoff/*` plugin in `@zgeoff/oxlint-config` check the code-style skill's
conventions for names and module layout. `zgeoff/function-verb` and `zgeoff/verb-contract` check
function names against the skill's role table, `zgeoff/module-order` checks the order of a file's
declarations, `zgeoff/file-named-for-export` checks that a file is named for its main export,
`zgeoff/no-abbreviated-names` checks value names, `zgeoff/no-class` bans classes, and
`zgeoff/no-destructured-params` bans destructured parameters. The
[config overview](./oxlint-config.md) covers the rest of the config.

## File names

The config runs `unicorn/filename-case` with `kebabCase`, so every linted file name is kebab-case.

`zgeoff/file-named-for-export` reports a file whose exports hold no name that matches the file's
name. The rule drops the hyphens from the file name, drops the underscores from each export name,
and compares the two without case. `parse-cli-args.ts` matches `parseCLIArgs`, `kettle-state.ts`
matches the type `KettleState`, and `max-kettles.ts` matches `MAX_KETTLES`. A default export counts
under the name it declares, or under the identifier it exports. The rule reports at the file's first
export.

The rule skips these files:

- `index`, `types` and `constants` files, which have no main export;
- a file with no exports;
- a file with a role suffix between its name and its extension, such as `rig.config.ts`,
  `boil.bench.ts` or `pour.test.ts`, because the tool that loads it sets its exports;
- a file with an `export * from` or an `export { default } from`, which hides the name it exports.

A file with only `export {}` has no exports. A default export wrapped in `satisfies` or `as` counts
under the name it wraps, and a dotted namespace such as `PourKettle.Spout` counts under its first
name.

List a file whose name and exports a loader fixes, such as a TanStack Router route file that exports
`Route`, in the `loaderFiles` option. Each entry has `files`, a list of globs relative to the repo
root, and an optional `exports` list. A file that matches `files` passes. With `exports`, it passes
only when it holds named exports alone, with no default export and no `export *`, and every name is
on that list. A file that fails the list still passes when its name and a main export match, as for
any file:

```jsonc
{
  "rules": {
    "zgeoff/file-named-for-export": [
      "error",
      { "loaderFiles": [{ "files": ["**/routes/**/*.tsx"], "exports": ["Route"] }] },
    ],
  },
}
```

The shared config ships no `loaderFiles` entry. An inline disable of the rule is refused by
[`zgeoff/no-rule-disable`](./oxlint-config.md#inline-disables).

To bump the config before every file passes, list the packages that still fail in the `pending`
option, which has the shape of
[`zgeoff/feature-folders`'s `pending`](./oxlint-config-feature-folders.md#the-pending-option). The
rule skips every file of a listed package:

```jsonc
{
  "rules": {
    "zgeoff/file-named-for-export": ["error", { "pending": ["packages/api", "packages/cli"] }],
  },
}
```

The rule takes a file's package to be the nearest folder above the file, up to the repo root, that
holds a `package.json`, so it still checks a package nested inside a listed one. A folder whose
`src/` holds the file wins over each `package.json` below it, such as one inside `src/` that only
sets the `type` field. With no list, or an empty one, the rule checks every file.

The rule reports an entry with no `package.json` at its path, with the fix "remove it from
`pending`". It never reports an entry whose package passes the rule, because that report needs a
parse of every file in the package. To find such an entry:

1. Remove the entry from `pending`.
2. Run `oxlint <entry>`. Expect: no `zgeoff(file-named-for-export)` report. When one shows, put the
   entry back.

## `zgeoff/function-verb`

The rule reports a function, method, or function-valued variable or property whose name starts with
a banned verb, and it names the role-table verb to use instead (`fetchUser` → use `read`). It also
reports a bare template prefix, such as a function named `on`. A name that does not start with a
lowercase letter passes. Each message names the `exemptNames` option, which lists names that a
library contract fixes. A `seed…` name passes only in test code: in a `test-utils` folder below the
repo root, or in a package whose nearest `package.json` names it `testing` or `@<scope>/testing`, as
a published test kit keeps its code in `src/`. An object-literal method or property named `fetch`
passes with no entry, because `Bun.serve`, oRPC's `RPCLink` and fetch adapters take their request
handler under that key. A top-level function or variable named `fetch…` stays reported.

```jsonc
{
  "rules": {
    "zgeoff/function-verb": ["error", { "exemptNames": ["execute"] }],
  },
}
```

## `zgeoff/verb-contract`

The rule reads each named function's verb and reports a body that breaks the verb's promise. It
reads declared return types, since it runs without type information. It runs three checks:

- **No I/O behind a no-I/O verb.** A function named with `is`, `has`, `can`, `should`, `build`,
  `parse`, `format`, `render`, `pick`, `find`, `get`, `collect` or `to` must not be async or await.
  It must not call `fs`, `child_process`, `Bun.spawn`, `Bun.file`, `Bun.write`, Bun's `$` shell
  under any import form, `fetch` or a Kysely `execute`, and must not read `process.env` or
  `Bun.env`. It must not call a function whose verb is on the rule's effectful list, such as
  `readConfig` or `ctx.writeText`. That check skips a callee imported from a package, a global, a
  bare method name such as `map.set`, and a method on a value the function declares itself. I/O
  inside an unnamed callback counts against the named function around it. A local alias of an I/O
  source, such as `const read = fs.readFileSync` or `const { spawn } = Bun`, counts as that source,
  and a local alias of a package's callee is skipped as the callee is.
- **Predicates return a boolean.** A function named with `is`, `has`, `can`, `should` or `probe`
  that declares a return type declares `boolean`, a type predicate, or a promise of one. A function
  that declares `boolean` and does no I/O starts with one of the four no-I/O predicate verbs. That
  check skips an effectful verb or `try`, whose function may return a success flag, and the
  framework prefixes `use`, `on` and `handle`.
- **`find` can miss, and `get` cannot.** A declared `find` return type holds `null`, `undefined`,
  `void`, `unknown` or `any`. A `get` function neither declares `null` or `undefined` nor returns
  either one as a literal or a bare `return`. Every check follows the file's own type aliases, and a
  type the rule cannot see, such as an import, a type parameter or an indexed access, never fails a
  check.

Each message names the `exemptNames` option, which has the same shape as the one of
`zgeoff/function-verb` and lists the names that a port or a library fixes, such as `findByText` from
testing-library:

```jsonc
{
  "rules": {
    "zgeoff/verb-contract": ["error", { "exemptNames": ["findByText"] }],
  },
}
```

## `zgeoff/module-order`

The rule checks the module order of the shared code-style skill in each file with a primary export.
The primary export is the default export, else the export whose name the file name kebab-cases, else
the file's only exported function or const. A file without one, such as a test file, passes. The
rule reports three breaks:

- **A helper first.** A private function sits above the primary export.
- **A helper out of composition order.** The helpers below the primary export follow it depth-first,
  each in the order its first reference appears.
- **A declaration away from its first use.** A const, type alias, interface or enum sits below its
  first use, or a helper sits between it and that use. A declaration the primary export uses may sit
  just above it.

The config's `import/first` rule reports an import after other code, so this rule leaves imports
alone. The rule leaves a const unchecked when a helper that runs as the module loads reads it,
because the const has to sit above the code that calls that helper.

`--fix` moves each declaration it can move without a change in behaviour, with the comments above
it, in one pass. A function declaration is hoisted and a type has no value, so both always move. A
const moves only when every use sits in a function body that runs after the module loads, and its
value is static. A static value runs no code and reads nothing that load-time code can change: a
literal, a function, an array, object, `new Set`, `new Map` or `new RegExp` over static values, or
an operator or template over primitive values, with an import only as a copied value. Any other
const stays where it is, and the rule still reports it. The fix makes no change when a move would
put a statement that ends without a semicolon before one that opens with a bracket or an operator.

## `zgeoff/no-abbreviated-names`

The `names` option maps each abbreviation to the text that replaces it, and the rule reports every
value name that has one of those names. The rule's default holds the abbreviations that the
code-style skill bans, so a repo config that sets only `allowedKeys` keeps them. A value name is any
name that a declaration, an import, an export alias, a key or a member write binds, so function,
class and method names count beside variables and properties. A key counts in each of its spellings,
so `src`, `'src'`, `['src']` and `#src` all report. A name matches whole, so `ms` reports `ms` but
not `timeoutMs`.

The rule leaves alone the names that hold no value of their own. A destructured key that an alias
renames belongs to the object being read, so the rule reports only the alias. A computed key that
reads a variable, such as `[src]`, names no property, and the rule checks the variable at its
declaration. Type names, type-only imports and exports, labels and quoted module names hold no
value, so the rule skips them.

The shipped config turns on `id-length` beside the rule, so a one-letter name fails too, other than
`x`, `y`, `z`, `$` and `_`.

The `allowedKeys` option exempts a key that an outside library or format fixes. The message names
it. An entry has the key and one scope:

- `{ "key": "src", "module": "xstate" }` exempts the key only inside the arguments of a call whose
  callee, or the root of whose member chain, is a binding imported from that module, such as
  `setup({ … }).createMachine({ … })`, or inside the type arguments of a type imported from it.
  Outside that scope, the rule reports the key unless another entry covers it. The rule always
  carries this entry for xstate's invoke `src`, and adds the entries from a repo's config beside it.
- `{ "key": "src", "files": ["policy/**"] }` exempts the key in every file that matches a glob
  relative to the repo root, for a wire or stored format that fixes it.

The option covers keys only, not variables, parameters or member writes.

## `zgeoff/no-class`

Objects come from factory functions, as the code-style skill requires, so the rule reports every
class declaration and class expression, in test files too. A custom error stays a class, because
`instanceof` checks and stack traces need one. The rule counts a class as a custom error when its
`extends` clause holds `Error` or another name that ends in `Error`, bare or as a member such as
`errors.BrewError`. It does not check the name of the class itself, and it reports a superclass
reached through a computed member, such as `errors['BrewError']`.

## `zgeoff/no-destructured-params`

The rule reports each object-pattern parameter, including one with a default. It skips array
patterns and destructuring assignments.

Playwright reads a test's fixture names from the object pattern of the callback's first parameter,
and it rejects a whole parameter, a default value or a rest element there.

The rule therefore exempts that first parameter in the calls below. The exemption is fixed, and no
option widens it. A default value or a rest element on the parameter loses it.

The exemption covers the callback that Playwright fills with fixtures:

- the body of `test(title, body)` or `test(title, details, body)`, and of `test.only`,
  `test.fail.only`, `test.skip`, `test.fixme` and `test.fail` in the same shape;
- the condition in the first argument of `test.skip`, `test.fixme`, `test.fail` and `test.slow`;
- the function of `test.beforeEach`, `test.afterEach`, `test.beforeAll` and `test.afterAll`, which
  is the only argument or the one after a title, since Playwright registers a hook's first function
  and ignores any after it;
- the first argument of `test.extend(...)`, as a fixture's function, bare or as the first element of
  a `[fixture, options]` tuple whose second element is an options object, written as a plain
  property rather than a getter or setter.

A parameter in any other position still reports, such as the second parameter of a test body, which
Playwright fills with `testInfo`. Playwright passes no fixtures to the callback of `test.step` or
`test.describe`, so those stay reported. A `satisfies`, `as` or non-null wrapper around the function
or the object changes nothing.

A `test` is Playwright's when it resolves, through the file's scopes, to one of these imports:

- `test` from `@playwright/test`, under any local name;
- `test` from a relative module that exports a `test` built by `.extend(...)` on a `test` it imports
  from `@playwright/test`.

A `const` built by `.extend(...)` in the same file is not Playwright's, and neither is a parameter
that shadows the import, a `let` or a `var`.

The rule reads the relative module from disk, parses it with `oxc-parser` and caches the answer per
module path. It reuses a cached answer only while the file's modification time is unchanged, and it
counts only top-level forms of the module. A path that names no readable file, a symlink, a file
whose real path lies outside the checkout, and a file over the size limit count as no module.

The rule still reports the object-pattern parameters of a function declared inside the callback, and
a `test` from any other module, such as `bun:test`.
