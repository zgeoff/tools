# rig

A repo's tests fall into lanes, and each lane needs its own timeout, its own process count and
sometimes its own set-up. `rig` is the one command that runs them all: it holds the table of lanes,
runs each lane with its limits under a memory cap, and gives the lint rules the same limits, so a
lane's timeout is written once. The [`@zgeoff/rig`](../../packages/rig/README.md) package holds it.
[Memory caps](./memory-caps.md) covers `diet`, which caps every command that rig starts, and
[the test-file rules](./oxlint-config-tests.md) cover the lint side of the limits.

## The lane table

The testing skill's
[Where each test runs](https://github.com/zgeoff/skills/blob/main/skills/testing/references/slow-tests.md#where-each-test-runs)
table lists the built-in lanes, and `standard-lanes.ts` in the package holds the same table as data,
which a test pins to the skill. A lane has a name, a file suffix (the unit and e2e lanes have none),
a per-test limit, and a process count. Every lane but unit runs its files one at a time in one
process, because each needs a real system that two files cannot share, and the unit lane runs as
many workers as the host's worker count allows. Every lane runs its files in random order with
`--no-isolate`, so the files of a process share one global, and a leak between files fails the run.
rig exits 2 on an `--isolate` argument and runs nothing.

Change the table in `rig.config.ts`. `defineRig` merges the declared lanes over the built-in ones
and returns the resolved table. Declare a lane with its own suffix and limit, or set a built-in
lane's `suffix`, `limit`, `memory`, `testMemory`, `start` and `stop`, except where the lane refuses
the field:

- `unit` takes only `memory` and `testMemory`. It runs the files that every other lane leaves, under
  the unit limit, with no hooks.
- `e2e` takes no `suffix`, because its folders select its tests.
- `browser` takes no `start` or `stop`, because its hooks are built in.

No lane takes the suffix `.unit` or `.e2e`, and no two lanes share a suffix. The lint rules key each
lane's limit by its suffix without the dot, and the e2e lane by its name, so a `.e2e` lane would
replace the e2e lane's limit there while rig kept its own. The unit lane holds no key, and lint
names a file without a lane after it, so a `.unit` lane's files would be reported under the unit
lane's name.

A refused field or a bad value throws an error that holds the lane and the field, because a config
file is outside input and a lane with a wrong limit would otherwise run unnoticed. The table is
data, so Node can import the config when oxlint loads its plugin.

## Arguments

`rig unit` and the lane commands pass every argument after the command on to `bun test`, so
`bun run test --seed=1` replays a run's order, and rig drops one `--` among them. rig exits 2 and
runs nothing on `--timeout`, since the lane's limit in `rig.config.ts` is its one per-test timeout;
on `--isolate`, since every lane runs its files in random order with `--no-isolate`; and on
`--concurrent`, since the [test memory limit](#the-test-memory-limit) needs one test at a time.
`rig related` takes changed file paths only, and exits 2 on an option.

An `e2e/` folder is the e2e lane's in a folder that holds a `package.json`, and at the repo root
only when the root `package.json` has no `workspaces` field.

Among those arguments, a path keeps only the lane's own files that it selects: a file, the files
under a folder, or, for a bare word, the files whose path holds it. rig resolves a path, with its
`.` and `..` segments, against the repo root, and a path outside the repo selects nothing. When the
paths select no file of the lane, as `rig unit ./src/oven.host.test.ts` does, rig names them and
exits 1. An option takes its value after `=`, as in `--rerun-each=2`, because rig reads every
argument that does not start with `-` as a path. So `--rerun-each 2` makes `2` a path, which selects
no file and fails the run.

## A lane's run

`rig <lane>` first reads the files that git tracks. When the lane has no tracked test file and the
arguments name no path, rig says so and exits 0 before any step, because `bun test` fails a filter
that matches no file. Otherwise it runs three steps, and the last one always runs:

1. `start` prepares what the tests need. A repo lane's `start` module default-exports a function
   that takes the lane context (repo root, lane, run ID and environment) and may return extra
   environment variables for the tests.
2. `run` starts `bun test` under `diet`, with the lane's limit as `--timeout`, its process count as
   `--parallel`, `--randomize --no-isolate`, the preload of the
   [test memory limit](#the-test-memory-limit), and its memory as `diet`'s budget. The lane's suffix
   filter or its `e2e` folders select the files. The folders are the `e2e` folders that git tracks
   in a folder that holds a `package.json`, and at the repo root only when the root `package.json`
   has no `workspaces` field. When the arguments name paths, rig narrows them to the lane's own
   tracked test files and hands `bun test` that exact list, because `bun test` runs any file a path
   names, whatever its lane. Paths that select none of the lane's files fail the run with exit code
   1, so a mistyped path never passes as a run with no tests.
3. `stop` cleans up, whether the tests passed, failed or never started. When `stop` throws, rig
   exits 1, and what it reports depends on how the lane ended:
   - after `start` or `run` threw, that error first and the stop error second;
   - after an exit code other than 0, an error with that exit code first and the stop error second,
     so the operator still sees that the tests failed;
   - after an exit code of 0, the stop error alone.

`rig` turns SIGINT, SIGTERM and SIGHUP into an abort. Every command rig starts runs in a process
group of its own, because a test can start a process that a signal to `bun test` alone leaves
running. The abort sends the group SIGTERM, then SIGKILL after a deadline, and the run waits until
no member of the group runs, so that `stop` can clean up. An aborted run exits 1 whatever the tests'
exit code was. A command that exits on its own has the rest of its group stopped the same way.

`rig unit` builds its `bun test` command from the same table: `--randomize --no-isolate`, and one
path ignore for every lane suffix and for the `e2e` folders. A lane declared in `rig.config.ts`
therefore leaves the unit run without any ignore list in `package.json`. Like a lane, `rig unit`
exits 0 when git tracks no unit test file. `rig related` runs the unit lane on the tests that the
changed files reach, as [The related tests](./pre-push-baseline.md#the-related-tests) describes.
`rig init` adds each missing `test` (as `rig unit`), `test:related`, lane, `bench` and `eval`
script, keeps the repo's other scripts, an existing `test` among them, and writes a starter config.
A second run changes nothing.

### The test memory limit

rig fails a test that grows its `bun test` process's peak memory by more than the lane's test memory
limit. A lane takes its limit from `testMemory` in `rig.config.ts`, a size in bytes or with a `K`,
`M` or `G` suffix for KiB, MiB or GiB, such as `'64M'`. A lane that declares none takes 100M:

```ts
export default defineRig({ lanes: { unit: { testMemory: '64M' } } });
```

**Why:** Bun keeps the memory that a test frees. A test that builds a huge input to reach a size
limit leaves its process that much bigger for every later test, so a run on a small host climbs
toward its cap. To fix a failing test, check the behaviour without building the whole input, such as
by setting a low size limit for the test.

Every `bun test` that rig starts, for a lane, `rig unit` or `rig related`, loads rig's preload and
gets the lane's name and limit in `RIG_TEST_MEMORY_LANE` and `RIG_TEST_MEMORY_LIMIT_BYTES`. rig sets
these after the lane's start hook and its programs, so neither can change the limit. Before each
test, the preload writes `5` to `/proc/self/clear_refs`, which resets the process's peak mark
(`VmHWM` in `/proc/self/status`) to its current memory (`VmRSS`), and reads the current memory.
After the test, it reads the peak and fails the test when the peak is more than the limit above the
start.

On a system without `/proc/self/clear_refs`, such as macOS, the preload checks nothing. When the
file exists and refuses the write, as some sandboxes do, the preload checks nothing either, and rig
prints one warning per run with the reason the check is off. rig tries the write once in its own
process before the tests start, so a run of many test processes still warns once. The tests still
run, because failing every test would block the run on a host that can't reset the mark.

rig exits 2 on a `--concurrent` argument and runs nothing, because the peak mark belongs to the
process, and tests that overlap would share it. The check still misses these on Linux:

- A test file's `test.concurrent` tests overlap, so a later test's start resets the mark and
  replaces the earlier test's starting memory.
- Bun runs a test's `onTestFinished` callbacks after the reading, so memory that a callback takes
  goes unmeasured.
- A test that only reuses memory an earlier test freed never grows the process, so which test fails
  can depend on the random order.

### Runs outside CI

A folder, a lane or the whole suite can run for many minutes on a small agent host, and time out
tests that the change didn't break. When the `CI` variable is unset, empty, `0` or `false`,
`rig unit` and each lane command run only when every path they get names a test file that git
tracks. When they get no path, a folder, a bare word, or an option such as `--reporter-outfile`
whose value would be the next argument, rig prints why, names `bun run test:related` and named test
files as the runs to use, and exits 2. It runs this check before every other step, so it exits 2
even when git tracks no test file. rig never refuses `rig related` for its width. To run wide
outside CI, set `RIG_ALLOW_WIDE_RUN=1`.

To run the tests of a named file whose name matches a pattern, pass `-t <name>` or
`--test-name-pattern <name>` beside the file: `rig unit src/a.test.ts -t boils`. rig joins each
option of `bun test` that takes a value to its value with `=`, such as `-t=boils` or `--retry=1`, so
the value is never read as a path. The options are `-t`, `--test-name-pattern`, `--preload`, `-r`,
`--rerun-each`, `--retry`, `--seed`, `--max-concurrency`, `--parallel-delay`, `--shard`,
`--path-ignore-patterns`, `--coverage-reporter`, `--coverage-dir`, `--reporter`,
`--reporter-outfile`, `-c`, `--config`, `--env-file`, `--tsconfig-override` and `--timings`. An
option other than a test name pattern joins only when the next argument has no leading dash.
`rig unit -t src/a.test.ts` names no file, so rig still refuses it, because bun would take the file
as the pattern and run every test.

Outside CI, rig also adds `--bail` to the `bun test` it starts, unless the arguments hold a `--bail`
or `--bail=<n>` of their own. Bun's `--timeout` is per test, so a `beforeEach` that never resolves
would fail every test in its file one full timeout at a time. With `--bail`, the run stops after the
first failure and exits non-zero, and rig starts no further `bun test` run after one fails,
including a run that carries your own `--bail` or `--bail=<n>`. CI and `RIG_ALLOW_WIDE_RUN` leave
`--bail` off, so a run shows every failure.

Once a run returns, rig exits the process with its exit code, so a hook that leaves an interval or a
socket open can't keep it alive.

`rig related` with no paths reads the branch's changes itself: each path that differs from the merge
base of `HEAD` and `origin/main`, whether committed, staged or unstaged, a deleted path and both
paths of a rename, and each untracked file that `.gitignore` keeps. When `origin/main` is missing or
shares no history with `HEAD`, it exits 2 with `git fetch origin main:refs/remotes/origin/main` in
its message. It reads the names through the folder it runs in, even when a hook exports `GIT_DIR`.

rig sets `RIG_TEST_RUN=1` on every process it starts, so a repo's test preload can tell rig's runs
from a bare `bun test` and refuse the bare one.

### Ignored paths

The config's `ignore` list holds globs, relative to the repo root, of paths that no lane tests, such
as a design folder or a package with a test runner of its own. One list serves every lane, because a
path that holds no test of the repo's lanes holds none for any of them. Every lane, `rig unit` and
`rig related` drop a tracked file from their selection when a glob matches the file or a folder
above it, as `bun test` skips a matched folder, and pass each glob to `bun test` as a
`--path-ignore-patterns` argument. `bun test` checks a file that a path names against the glob, but
never against the folders above it, so rig drops ignored files from a path selection itself. A repo
lists these paths in `ignore`, and never in `bunfig.toml`, because a `--path-ignore-patterns`
argument replaces the `pathIgnorePatterns` list there, and rig passes one to every unit and e2e run.

- A path argument that selects only ignored files fails the run, as one that selects only another
  lane's files does.
- An `e2e` folder needs no program when each of its test files is ignored or belongs to a lane with
  a suffix, because the e2e lane runs none of them.
- `rig related` runs no test for a changed file, or a sibling test, that a glob matches.

### The bunfig of each test

`bun test` reads only the `bunfig.toml` of the folder it runs from, and resolves each preload
against that folder, even when `--config` names another file. So `rig unit` and `rig related` split
the unit tests into one `bun test` run for each bunfig:

- A test that a glob of a `bunfigs` entry in `rig.config.ts` matches runs from the repo root with
  `--config=<path>`, where `<path>` is the entry's bunfig. The first entry that matches the test
  takes it, even from a package with a `bunfig.toml` of its own.
- Any other test under a package folder with a tracked `bunfig.toml` runs from that folder. A
  package folder holds a tracked `package.json`, and the deepest one above the test takes it. The
  run gets its paths and ignore globs relative to the folder: rig keeps a glob that starts with
  `**/`, strips the folder from a glob under it, and drops the rest.
- Every other test runs from the repo root under its `bunfig.toml`. In a run of the whole lane,
  `rig unit` lets `bun test` find these tests, and passes a path ignore for each package folder and
  `bunfigs` glob that another run takes.

The runs go one at a time, root run first. A run starts even when an earlier run failed, so the
output shows every failure, and rig exits with the first failing run's exit code. After an abort,
rig starts no further run. A `--watch` run never exits, each `--coverage` or `--reporter-outfile`
run writes its file from its own folder or over the one before, and a relative `--preload` resolves
against each run's folder. So rig refuses these flags with exit 2 when the tests need more than one
run, and refuses all but `--watch` when the one run starts from a package folder. The other lanes
run from the repo root under its `bunfig.toml`, where their hooks and program builds run.

A repo whose React tests need a DOM preload names that bunfig and the tests it runs:

```ts
export default defineRig({
  bunfigs: [{ path: 'bunfig.dom.toml', files: ['packages/viewer/**/*.test.tsx'] }],
});
```

## The browser lane

The browser lane runs `.browser.test.ts` suites against Chrome through `Bun.WebView`, one file at a
time in one process. It is built into rig, so its three steps are code in the package, and a repo
declares no hooks for it.

### Folders

The run folders sit in the repo's git-ignored cache, at
`node_modules/.cache/rig/browser/<host name>/<run ID>`, never in `TMPDIR`, because a host's `TMPDIR`
can sit in memory and each Chrome profile takes megabytes. Each host name keeps its own runs,
because a container that mounts the repo sees other process IDs than its host. The run ID is the rig
process's ID, and the lane passes it to the tests in `RIG_BROWSER_RUN_ID`, because the lane makes
the run's folders before the tests start and removes them after the tests end.

### Chrome's temp folder

The tests get a short `TMPDIR`, because Chrome stops at startup when its socket path is longer than
the 107 bytes a Unix socket address holds, and the suites then fail with
`Chrome process closed the pipe`. That `TMPDIR` is a folder for the run inside a private folder
named `rig-browser-<uid>` in the system temp folder, or in `/tmp` when the system temp folder's path
is too long. Every user of a host shares `/tmp`, so the lane checks the private folder's owner and
mode before it writes there.

### The build and the preload

The lane runs the repo's `build:browser` script once, when the repo defines one, with the build
folder's path in `RIG_BROWSER_BUILD_DIR`, before the tests start. The preload runs once in the test
process. It fails the run when the lane set no run ID, or when the lane ran a build and its folder
is empty, and it starts Chrome on a profile folder of the process's own inside the run folder. Every
later view in the process, in every file, reuses that Chrome. `Bun.WebView` never removes the
temporary profile that it makes under `bun test`
([oven-sh/bun#45389](https://github.com/oven-sh/bun/issues/45389)), so a Chrome on its own profile
would leave a folder behind on each run.

### Run and stop

The run is `bun test --parallel=1 --randomize --no-isolate` over the suites, with the lane's preload
and the lane's limit. A test closes each view it opens in `onTestFinished`, because the next file
runs in the same process. After the last file, the preload kills each process that the test process
started and waits until they exit, because Chrome's helper processes outlive `bun test`, and `diet`
keeps its cgroup while one runs. Afterwards the lane removes both run folders, unless it could not
stop a process group, because that group can still write there and a later sweep needs its record.

### Process groups and the sweep

Each command, the build and the tests, runs in a process group of its own, because both start
processes, such as Chrome, that a signal to the command alone leaves running. The command's shell
records its group by moving the lane's pending record for that command to the group ID. An abort
sends the group SIGTERM, then SIGKILL after a deadline, and the lane waits until no member of the
group runs.

A run that SIGKILL stops leaves its groups running and its folders in place. The next run's sweep
removes a run folder only when the run's process and every group it recorded have exited. The
pending records make that decision sound: the sweep removes an exited run's pending records before
it reads the groups, and a command starts only after it claims its record, so no command of an
exited run can record a group after the sweep has read the run. A zombie counts as exited, because a
host whose first process never reaps its orphans keeps them forever. A process or group that `ps`
fails to list counts as live, so a failed listing never lets the sweep remove a run.

The lane runs under `diet`, and never under `ulimit -v`. Chrome's V8 sandbox reserves far more
address space than it uses and stops when it cannot, and no flag turns the sandbox off, so Chrome
fails under a cap that the lane's memory use never reaches. A cgroup cap counts only the memory a
process uses. The recorded shell runs `bash` on `diet`'s script, which rig resolves from its own
`@zgeoff/diet` dependency, so a repo's `PATH` never decides which cap runs.

## Programs, benchmarks and evaluations

An e2e test runs the program it checks. `rig.config.ts` declares each program with its package,
source, build command and artifact, and `defineRig` checks every entry. `rig e2e` refuses an `e2e`
folder in a package that no program names, builds each program once in its package folder before the
tests start, and sets `RIG_PROGRAM_<NAME>` to the artifact's absolute path in the tests'
environment. rig owns only which command runs: `resolveProgram` in `@zgeoff/rig/e2e` reads that
variable and gives the command and the repo root, and the test spawns the command itself. With the
variable unset, `resolveProgram` throws when `CI` is set, so CI never tests an unbuilt program, and
otherwise gives a command that runs the source with bun. It finds the repo root by walking up to
`rig.config.ts`.

`rig bench` runs each tracked `bench/*.bench.ts` and `src/**/*.bench.ts` file of a package in a
process of its own, under `diet`, because a benchmark's heap must not leak into the next one. The
process runs the file's `defineBench` result through `run-bench-file.ts`: `setup` once, then for
each concurrency level 5 warm-up rounds and 20 measured rounds of that many calls at once. After the
rounds settle, it calls the `setup` result's `Symbol.asyncDispose` when it has one, so a program
that `setup` started stops even when a run throws. When the run and the dispose both throw, the
process throws an `AggregateError` that holds both, the run's error first. The process appends one
JSON line per level to a report file and exits 0 whatever the median, and `rig bench` reads the
report and judges the budget, because only the parent knows whether the numbers belong to the head
or to a base.

With `--base <ref>`, `rig bench` adds a detached worktree of the ref in a run folder under
`git rev-parse --git-common-dir`, which git never lists as untracked, runs
`bun install --frozen-lockfile` there. It runs that side from the worktree's copy of the folder that
`rig` started in, found with `git rev-parse --show-prefix`, so both sides read the same package's
config, programs and lane. The base runs through the head's `run-bench-file.ts`. A bench file from
an older rig has no `concurrency`, so the runner reads it as level 1. Every path out of the
comparison removes the worktree with a signal of its own, so an aborted run still cleans up. When
the removal fails and `git worktree list` still names the worktree, the run folder stays, because
deleting it would leave git a registration with no folder.

Before the first file of each side, `rig bench` builds each program and sets `RIG_PROGRAM_<NAME>`
through the same code as `rig e2e`, so a benchmark that starts a program from `resolveProgram` runs
the artifact in CI. When `bench.lane` names a lane, the lane's `start` hook runs before the first
file and its environment reaches every file, and the `stop` hook runs after the last, whether the
benchmarks pass or not. `rig eval` runs each tracked `evals/<name>/run-<name>-eval.ts` script with
`bun` from the repo root, one after another.

## One source for the limits

`@zgeoff/oxlint-config` reads `rig.config.ts` when oxlint loads its plugin. Its `max-test-timeout`
and `test-beside-module` rules then take each lane's limit and suffix from the resolved table, so a
limit changes in one file. oxlint runs a plugin under Node, which strips the types of a `.ts` file
from version 22.18, and rig's package therefore ships a built Node entry that the config's
`@zgeoff/rig` import resolves to. Bun resolves the same import to the source.

The plugin checks the resolved table with rig's own parser, so rig and the lint rules refuse the
same tables with the same reason. It loads the parser from the `@zgeoff/rig` that resolves from the
repo root, the copy that the repo's `rig.config.ts` imports. A repo with a `rig.config.ts` therefore
already depends on `@zgeoff/rig`, and `@zgeoff/oxlint-config` declares no dependency on it.

The plugin fails to load in two cases. When Node cannot read `rig.config.ts`, the plugin's error
carries the import error. When the file's default export is no table that `defineRig` returns, the
error carries the parser's reason.

A repo with a `rig.config.ts` that also sets the rules' `lanes` option gets one config error from
each rule. A repo without the file keeps the rules' own table. The
[test timeout check](./oxlint-config-tests.md#the-test-timeout-check) takes its lane limits from the
same resolved table.

## The journeys that test rig

rig's own e2e journeys run rig through the command that `resolveProgram` gives for the `rig` program
in this repo's `rig.config.ts`. The config also gives the e2e lane a start hook that builds rig once
per run, packs it with `bun pm pack`, and unpacks the tarball, and its Chrome warm-up runs the
unpacked bin. A broken build, a `files` list that drops a module the CLI loads, or a bin that the
tarball lacks therefore fails the lane. The pack sits in a cache folder under rig's own
`node_modules`, because the repo's isolated linker links rig's dependencies there and not at the
repo root. The stop hook removes the run's pack, and the next run's start removes any pack whose run
has exited.

The `chex` program's build packs chex the same way and extracts the tarball under chex's own
`node_modules`, so chex's e2e tests run the product a user installs. rig therefore needs no
dependency on chex, which would close a cycle with chex's dependency on rig and stop release-please.
Each build extracts into a folder of its own and then moves the `package` link to it, so a second
`rig e2e` run in the same checkout leaves the first run's files in place. A build removes only the
folders whose rig process has stopped, which the build reads from `$PPID`.

A fresh CI runner's first Chrome start is the slow one, so after it unpacks the bin, the start hook
starts Chrome once and the journeys that start Chrome never pay for that first start. The hook
creates a git repo inside the run's pack folder that tracks one browser suite, because rig skips a
lane whose test files git does not track. The suite's one test writes a mark file. The hook runs the
packed bin's browser lane on that repo, and it fails the e2e lane when that run fails or leaves no
mark file, so a warm-up that started no Chrome never passes silently.
