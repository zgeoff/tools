# oxlint-config test-file rules

Eight rules of the `zgeoff/*` plugin in `@zgeoff/oxlint-config` check test code and benchmarks; two
of them also read other files. `zgeoff/test-beside-module` keeps each test file beside the module it
tests, `zgeoff/setup-test-only` keeps a test file's module level to `setupTest()` and its tests,
`zgeoff/test-shape` keeps a `bun:test` file to flat `test()` calls with titled behaviour,
`zgeoff/no-file-snapshot` bans file snapshots, `zgeoff/max-test-timeout` keeps each test within the
time limit of its lane, `zgeoff/no-test-sleep` bans a fixed delay in a test file,
`zgeoff/use-testing-kit` keeps a test file or a `test-utils/` folder from copying a function that
`@zgeoff/testing` exports, and `zgeoff/bench-shape` keeps a benchmark file to one `defineBench`
benchmark. The [seeding rules](./oxlint-config-seeding.md) check where test code writes a database,
and the [config overview](./oxlint-config.md) covers the rest of the config.

## `zgeoff/test-beside-module`

A `<name>.test.ts` or `<name>.test.tsx` file needs a non-test file `<name>.<ext>` in the same
directory — `.ts`, `.tsx`, `.sh`, `.json`, or any other single extension, so `install.test.ts` may
test `install.sh`. The suite directories are exempt, and no other subdirectory is: `e2e/` and
`evals/` at the repo root (the nearest ancestor holding `.git`, else oxlint's working directory) or
in an app root (a directory that holds a `package.json`), and every package whose directory name
ends in `-e2e`. An `integration/` directory gets no exemption, because `chex test-layout` fails it.
The repo root itself is exempt too: a test with no suffix that sits there needs no module, because
it checks the repo's config files, such as `agent-hook-entries.test.ts`; a name with a suffix that
is not a lane still needs its module there. Move any other test beside a module it tests, or split
it into one test file per module. `chex lint-overrides` refuses a repo config that turns the rule
off; the `lanes` option below is the only setting a repo adds. A test that spans files that share no
module name sits in the repo root, as above, or beside the module it tests the most.

A storyboard suite needs no module. A test file whose module level holds only imports, types and
calls of `describeSceneChecks(...)` or `describeFrameChecks(...)`, imported from
`@zgeoff/storyboard/checks` or `@zgeoff/storyboard/browser`, passes with no module beside it, since
`storyboard new` writes `storyboard.test.ts` and `storyboard.browser.test.ts` into a folder that
holds scenes and no `storyboard.<ext>`. A file that adds any other statement still needs its module.

A lane suite, such as `<name>.browser.test.ts`, tests the same module as `<name>.test.ts` and needs
only `<name>.<ext>`; the suffix lets the repo's test script run the suite in its own lane. The rule
treats the standard lanes of `zgeoff/max-test-timeout` as lanes with no configuration. A repo that
has a [`rig.config.ts`](./rig.md#one-source-for-the-limits) takes its lanes from that file, and the
rule reports a `lanes` option there, once per file, because the option would give the lanes a second
source. A repo without one adds its own lanes with the `lanes` option, in either of that rule's
forms, and the standard lanes stay beside them:

```json
{ "rules": { "zgeoff/test-beside-module": ["error", { "lanes": { "kvm": 60000 } }] } }
```

Any other suffix is part of the name. A second test file for a module (`<name>.host.test.ts`) needs
its own `<name>.host.<ext>`, so the rule reports it beside only `<name>.ts`.

## `zgeoff/setup-test-only`

A `<name>.test.ts` or `<name>.test.tsx` file declares one function, `setupTest()`, as the testing
skill requires. At module level the rule allows imports, `type` and `interface` declarations, one
`setupTest` function declaration, and statements that call `test`, `test.each`, `test.skipIf` or
`test.if`, or a chain of them, with `test` under its local alias when the `bun:test` or
`claude-code/testing` import renames it. It reports every other statement, outside the Playwright
and storyboard calls, and the skip gates, below: a `let`, a `var`, a class, an enum, a second
function, an export, and a call such as `expect(...)`. The message holds the three ways out of a
helper: inline it, swap it for a registered matcher, or move it to the shared test utils with tests
of its own.

The rule counts the test calls of Playwright and storyboard too. A call of `test`, `test.use`,
`test.describe`, `test.describe.configure`, `test.describe.serial`, `test.describe.parallel`, a
hook, `test.setTimeout`, `test.slow`, `test.fail` or `test.fixme` passes when `test` is imported
from `@playwright/test` or from a relative module that builds it with `.extend(...)`. A call of
`test.skip` whose first argument is a function, as in
`test.skip(({ browserName }) => browserName === 'webkit', 'no kettle')`, is Playwright's skip for a
whole file and passes. A call of `test.only`, `test.skip` with a title or `test.expect` on it still
reports, and so does a Playwright `test` that the file builds itself. A call of
`describeSceneChecks(...)` imported from `@zgeoff/storyboard/checks` passes too, and so does a call
of `describeFrameChecks(...)` imported from `@zgeoff/storyboard/browser`, under the local name an
import alias gives it. A call of any other function still reports.

Outside Playwright's file skip, a module-level call of `test.skip`, `test.todo`, `test.only` or
`test.failing`, in any chain of modifiers, reports with a message that names
`test.skipIf(<condition>)`, the one skip the testing skill allows. A call of `test.concurrent`
reports with its own message too, because the tests that register cleanup with `onTestFinished` must
run in order.

In a file that imports `bun:test`, the rule leaves a call of Bun's `describe`, `it` or a hook,
through any chain of modifiers, to `zgeoff/test-shape`, so each such call gets one report, with the
advice that fits it. A call of a function with one of those names from another module still reports
here.

A module-level `const` passes only as a skip gate: a declarator that binds at least one name, each
binding read, and read only at collection time, inside an argument of the test runner's `skipIf` or
inside the initializer of another gate. The runner is `test` as `bun:test` exports it, under its
local alias if the import renames it, or a chain of its modifiers, so `matrix.skipIf(rows)` is not a
gate read. A file that imports no `test` uses the global one, unless an import or a module-level
declaration of its own takes the name `test`. A read inside a function never counts, so a `skipIf`
in `setupTest()` or a test body leaves its `const` reported. A gate derived from an awaited probe
passes beside the probe, in the same declaration or its own, but consts that only read each other
never reach a `skipIf` and report. A `const` that nothing reads reports too, and so does a
declarator that binds nothing, such as `const {} = registerHooks()`. The rule does not check the
comment that the skill asks a gate to carry.

The rule also reports an `if` and a ternary in the body of the module-level `setupTest()`, because
the testing skill gives `setupTest()` no `if`: a branch there picks a scenario, and the scenario
belongs in the test. The message tells the agent to move the case into the test that needs it. An
`if` with `else if` arms reports once, at its first `if`. A branch in a nested block or loop
reports, and a branch in a function nested in `setupTest()`, such as a stub callback or a dispose
method, does not, because it runs only when the unit calls it. `??`, `&&` and `||` pass, so
`options.clock ?? buildStubClock()` stays as default wiring.

An optional spread passes too: a ternary that is the whole argument of an object spread, with `{}`
as one arm, such as `...(lid === undefined ? {} : { lid })`, which adds an optional property. An
object spread ternary with two non-empty arms reports, and so does a ternary inside an arm of an
optional spread.

## `zgeoff/no-file-snapshot`

Snapshots are inline only, so the golden value sits in the test that pins it. The rule reports every
`toMatchSnapshot` and `toThrowErrorMatchingSnapshot`, which write a `.snap` file;
`toMatchInlineSnapshot` and `toThrowErrorMatchingInlineSnapshot` stay allowed. It also reports a
linted file that has a `__snapshots__/<file name>.snap` beside it, at the first statement. oxlint
never visits a `.snap` file, so a snapshot file whose test file is gone is not reported.

## `zgeoff/max-test-timeout`

Each lane has a per-test time limit, and a test in the unit run keeps the default timeout of
`bun test`. A test that needs longer hides a cost that the testing skill's
[Slow tests](https://github.com/zgeoff/skills/blob/main/skills/testing/references/slow-tests.md)
table names a fix for, so the rule reports, in any linted file, a timeout above the limit of the
file's lane:

- a number argument after the name of a `test`, `it` or `describe` call, or of a chain of their
  modifiers, such as `test.skipIf(gate).each(rows)(…)`;
- the `timeout` of an options object in the same place;
- the argument of `setDefaultTimeout`.

The names come from `bun:test`, under their imported names when an import renames them or as members
of a namespace import, or are the globals that `bun test` defines. A name bound any other way, such
as an import from another module, is not checked. The rule reads a number literal, arithmetic on
number literals, and a `const` that holds one of them; it leaves any other value unreported, such as
one read from the environment.

The file's lane comes from its suffix first, then its directory, because the default run leaves a
suffixed file out wherever it sits. A `<name>.<lane>.test.ts` or `.test.tsx` file is in its lane
when the lane is a standard one or one that the `lanes` option declares, except `e2e`, whose
directory alone selects it. Any other file under an `e2e/` directory or a `-e2e` package that
`zgeoff/test-beside-module` exempts is in the `e2e` lane, and every other file is in the unit run,
`evals/` included. The standard lanes and their limits are the ones in the skill's
[Where each test runs](https://github.com/zgeoff/skills/blob/main/skills/testing/references/slow-tests.md#where-each-test-runs)
table, which a test of the rule pins. A repo with a `rig.config.ts` gets every lane and limit from
the table that file resolves, and the rule reports a `lanes` option there as
`zgeoff/test-beside-module` does. In a repo without one, the `lanes` option maps a lane to its limit
in milliseconds, and an entry adds a project lane or changes the limit of a standard one:

```json
{ "rules": { "zgeoff/max-test-timeout": ["error", { "lanes": { "kvm": 60000 } }] } }
```

The option also takes a list of lane names. Each listed lane that is not standard gets the limit of
the `e2e` lane, so a config that lists lane names keeps passing lint until it states each limit.

To fix a test over its lane's limit, find its cause in the "Slow tests" section of the testing
skill, then rewrite the test or split it into tests that each finish within the limit. Never move it
to another lane: only the owner may raise a lane's limit. `chex lint-overrides` refuses a repo
config that turns the rule off, and the `lanes` option is the only setting a repo adds.
[`zgeoff/no-rule-disable`](./oxlint-config.md#inline-disables) refuses an inline disable.

### The test timeout check

oxlint lints only JavaScript and TypeScript files, so it cannot read a `package.json` script or a
`bunfig.toml`. The pre-push baseline's
[`run-test-timeouts-check.ts`](../../packages/chex/src/test-timeouts/run-test-timeouts-check.ts)
reads them as `HEAD` holds them, as the `test-timeouts` job before a push and the
`Check test timeouts` step of the shared pull-request checks. It reports:

- each `--timeout` above the script's limit, and each `--timeout` of 0, which Bun reads as no
  timeout, in either the `--timeout 20000` or the `--timeout=20000` form. The check reads the words
  that a `bun test` command in a `package.json` script hands Bun after the shell removes quotes and
  escapes, up to `--`. Options may come before `test` in the `--name=value` form, as in
  `bun --no-env-file test`. A newline or an operator such as `&&` ends a command, and a command
  named `echo` or `printf`, quoted or bare, runs no `bun test`;
- each `bunfig.toml` whose `[test] timeout` is above the limit of its directory's lane;

A `test:<lane>` script gets the limit of its lane, and every other script gets the unit limit. The
check exempts the `test:related` script, which runs the shared related-test runner.

The check takes the lanes and their limits from one source:

- in a repo with a [`rig.config.ts`](./rig.md#one-source-for-the-limits), from the lane table that
  the file's `defineRig` call returns. The check ignores the `lanes` option of the oxlint config
  there. Only an import runs the `defineRig` call, and an import reads the working tree, so the
  check exits 2 when the working tree's `rig.config.ts` differs from `HEAD`. It also exits 2 when
  the default export holds no list of lanes;
- in a repo without one, from the `lanes` option of `zgeoff/max-test-timeout` in the root
  `.oxlintrc.json`, beside the standard lanes of that rule.

The check keeps its own copy of the standard limits, because neither chex nor the copy of the check
that repo-sync puts in each repo can import the oxlint config package. When a limit changes, change
both copies and the Lanes table of the testing skill in the same change.

## `zgeoff/test-shape`

A `<name>.test.ts` or `<name>.test.tsx` file that imports `bun:test` keeps the structure rules of
the testing skill. oxlint's own jest and vitest rules match only their runners' imports, so they
miss a `bun:test` file. The rule reports:

- a call of `describe`, `it`, `beforeAll`, `beforeEach`, `afterAll` or `afterEach`, or of one of
  their modifiers, such as `describe.each` or `describe['only']`;
- a `toEqual` matcher on a value that `expect` made, read by name or by a string key such as
  `['toEqual']`;
- a `test()` title, in any modifier or `test.each` form, that starts with neither `it ` nor a
  `#<unit> ` prefix, where the unit may be a dotted path such as `#sessions.enrol`;
- a `bun:test` import that renames a binding or takes the namespace, so each call reads as the name
  that `bun:test` gives it.

Each of these checks applies only to Bun's own function: the name at the root of the call resolves
to an import from `bun:test`, or to a global that the file never declares, which Bun's runner
provides. A `describe` imported from another module, or a `toEqual` method of another object,
passes.

A title held in a variable or built by a call passes, because the rule reads only a string or a
template literal. A file that imports another runner, or only types from `bun:test`, is left alone.

## `zgeoff/no-test-sleep`

Wait on a condition in a test, as the testing skill requires. The message names the fix for each
case: advance a fake clock (`createFakeClock` and `runClockUntil` from `@zgeoff/testing/clock`) to
test an elapsed time, wait on a later event that proves an earlier one never came, and, where a real
process fixes the time (an end-to-end test of a VM), poll the process's output inside a wait helper.
In a `<name>.test.ts` or `<name>.test.tsx` file, lane suites included, the rule reports:

- `Bun.sleep` and `Bun.sleepSync`;
- the `sleep` and `sleepSync` of the `bun` module, and the `setTimeout` of `node:timers/promises` or
  `timers/promises`, under any local name or read through a namespace or default import;
- a `setTimeout` or `globalThis.setTimeout` call inside the executor of a `new Promise`.

A sleep inside a wait helper passes. A wait helper is a function whose name starts with `waitFor` or
`waitUntil`, followed by the end of the name or a capital letter, such as `waitForExit` or
`waitUntilIdle`. Its name comes from its declaration, or from the variable, the object key or the
method that holds it. A sleep inside a function that the helper holds passes too, so a helper may
poll its condition in a loop with a short sleep between reads. `waitForward` is not a wait helper.

In a test file under an `e2e/` folder or a package folder whose name ends in `-e2e`, a sleep also
passes when a `// rate: …` or `// fault: …` line comment sits on the line directly above the nearest
statement that holds it. Under the testing skill, an end-to-end test may set the rate of a workload
or the offset of a seeded fault with a real delay when a comment names it, and the rule reads only
this form of that comment. The rule still reports the sleep when a blank line separates the comment
from the statement, when the comment is a block comment, when the sleep sits in a `case` label, and
in a test outside those folders.

## `zgeoff/use-testing-kit`

A repo takes a test helper from `@zgeoff/testing` and does not write its own. The rule reads the
kit's value exports from the installed package when it lints, so a new kit export needs no change to
the rule: it resolves `@zgeoff/testing` from the linted file the way node does, reads the `exports`
map, and collects the names each subpath exports from its source, with no TypeScript compiler. When
the package is not installed, the rule reports nothing. The rule reports:

- a function declared under a `test-utils/` folder, or in a `<name>.test.ts` or `<name>.test.tsx`
  file, as a function declaration or as a variable that holds a function, when its name is a kit
  export that holds a capital letter, such as `waitFor`. A name with no capital letter, such as
  `run` or `start`, is skipped, since a repo may use it for something else;
- an import of `setupServer` from `msw/node`, and any import from `@mswjs/interceptors/fetch`, in
  any file. The message points at `createTestNetwork` from `@zgeoff/testing/fetch`.

The rule skips the kit's own package, since a kit file is where the export lives. It also skips each
package that the installed kit's `package.json` names in any dependency field, such as
`@zgeoff/std`, because that package could import the kit only through a dependency cycle.

## `zgeoff/bench-shape`

`rig bench` runs a benchmark file only through its default export, and measures it against the
budget that `defineBench` takes ([benchmarks and evals](../guides/benchmarks-and-evals.md)). A file
that times its code another way never runs under `rig bench`, and no budget fails it.

In a `<name>.bench.ts` or `<name>.bench.tsx` file, the rule reports a default export that is not a
call of `defineBench`, imported by that name from `@zgeoff/rig/bench`. The import may give it
another local name. The rule reports a file with no default export at its first statement. A
`defineBench` that the file declares, or imports from another module, does not count.
