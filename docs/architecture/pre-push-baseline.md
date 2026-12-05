# The pre-push baseline

The pre-push baseline is the set of lefthook jobs that a repo runs before a push.
[`@zgeoff/chex`](../../packages/chex/README.md) ships it as
[`lefthook.yml`](../../packages/chex/lefthook.yml), which a repo's own `lefthook.yml` extends from
`node_modules/@zgeoff/chex/lefthook.yml`, and this repo's `lefthook.yml` extends it too. repo-sync
no longer delivers a baseline: a repo takes it from chex. The baseline runs its jobs one at a time,
so a push fits a host with little memory or a machine shared by parallel agents. CI keeps every
whole-tree check required.

## A checkout without the baseline

lefthook drops an `extends` entry whose file is missing, and prints nothing. In a checkout with no
`node_modules`, such as a fresh worktree before `bun install`, a commit or a push would run only the
repo's own jobs. So `chex init` writes a `chex-baseline` job first in the repo's own `pre-commit`
and `pre-push` jobs, and this repo's `lefthook.yml` holds the same job. lefthook runs a repo's own
jobs before the jobs of an extended file. When `node_modules/@zgeoff/chex/lefthook.yml` is missing,
the job prints the path and `run bun install, then try again`, and fails the commit or the push.

## What the baseline runs

The baseline runs `format:check` over the whole tree, the repo's `typecheck` over the packages the
branch changes, and plain `oxlint`, the shell, docs and workflows checks and the sibling tests over
the files the branch changes. The chex-lint, chex-shell, chex-docs, chex-workflows,
chex-workflow-config and chex-test jobs run only when the branch changes a file that matches their
glob, and the other jobs run on every push. CI runs the dependency gates check on every pull
request, and the baseline leaves it out, because it asks the npm registry about each package and
takes most of a minute.

| Job                  | Runs                                     | Reads                                                           |
| -------------------- | ---------------------------------------- | --------------------------------------------------------------- |
| chex-uncommitted     | `chex uncommitted`                       | the files the branch changes                                    |
| chex-format:check    | the repo's `format:check` script         | the whole tree                                                  |
| chex-lint            | `oxlint --no-error-on-unmatched-pattern` | the changed code files                                          |
| chex-shell           | `shellcheck` and `shfmt -d`              | the changed shell files                                         |
| chex-docs            | the repo's `check:docs` script           | the docs each check picks                                       |
| chex-workflows       | `actionlint`, then `chex workflows`      | the changed workflows                                           |
| chex-workflow-config | `chex workflows`                         | the changed config files                                        |
| chex-commits         | `chex commits --pushed-refs`             | the pushed commits                                              |
| chex-local-paths     | `chex local-paths --pushed-refs`         | the pushed commits                                              |
| chex-test-timeouts   | `chex test-timeouts`                     | the files `HEAD` holds                                          |
| chex-lint-overrides  | `chex lint-overrides`                    | the files `HEAD` holds                                          |
| chex-typecheck       | `chex typecheck`                         | the changed packages, as [The type check](#the-type-check) says |
| chex-test            | `rig related`                            | the changed code files                                          |

The repo's `check:docs` script names the docs checks it takes, such as `chex prose length links`.
[`chex init`](../../packages/chex/README.md) writes a default when the repo has none. A repo with no
`check:docs` script fails the docs job, because the job never picks checks by the files a repo has.
The baseline file adds no job to `pre-commit`, so a commit runs only the repo's own jobs: its
staged-file fixers and the `chex-baseline` guard that `chex init` writes. The type check runs on
push, where it stops a broken type leaving the machine.

Of the baseline's jobs, the uncommitted check runs first. It fails the push when a file the branch
changes or deletes differs from the pushed commit on disk or in the index, such as a staged change
or a deleted file back on disk, and it names each such file. The checks after it read the files on
disk, so a fixed copy on disk would hide a fault in the commit that the push sends. A change to a
file the branch leaves unchanged passes. A deleted path that a folder link on disk reaches, such as
a skill under a `.claude/skills` link to `.agents/skills`, passes: git tracks no file beyond a link.

A check whose program the machine lacks, such as `shfmt` or `actionlint`, prints a notice and
passes, because CI installs the program and runs the check. The workflow lint below is the
exception: it still runs without actionlint. The commits and local-paths checks read the commits
that each pushed ref sends, from the ref lines that git hands the hook on stdin. A ref that the push
creates sends the commits that origin's default branch lacks, a ref that it updates leaves out the
remote ref's commit too, and a ref that it deletes sends none. Run outside a push, as in CI, the two
checks read the branch's commits.

The workflows check ignores one actionlint error, on the `queue` key of `concurrency`: GitHub
documents the key, and the pinned actionlint rejects it. The ignore lapses on an expiry date that
the hook shares with the workflows check in CI. After that date the check reports the key again,
until an actionlint release that knows the key replaces the ignore.

The workflow lint checks the rules that the ci-design skill's
[Step scripts](https://github.com/zgeoff/skills/blob/main/skills/ci-design/SKILL.md#step-scripts)
section lists, over the changed files under `.github/workflows/` and `sync/src/workflow-callers/`,
where tools keeps the callers it delivers. It runs even when the machine lacks actionlint or
actionlint fails, and it prints each fault and fails the push. In a repo that calls the shared
`checks.yml` it also checks the ci-design skill's rules for `pr.yml` and `main.yml`, and reads every
workflow and the pre-push hook when the branch changes a workflow, `.github/ci.yml`, `package.json`
or a lefthook file, because the rules read across those files. The chex-workflow-config job runs
`chex workflows` for `.github/ci.yml`, `package.json` and a lefthook file, which actionlint does not
read.

To turn off one `chex workflows` rule, write `# chex-allow <rule>: <reason>` on a job's key line or
on the line above it. Each finding starts with its rule's name. For a rule on the whole workflow,
write the comment above `on:` or `concurrency:`, and for a pre-push command, on its line in the
lefthook file or above it. Only a YAML comment counts. A comment without a reason, or with a rule
name that doesn't exist, is a finding itself.

Each job runs its command under [`diet`](./memory-caps.md), so in a
[mode](./memory-caps.md#the-modes) that caps, a job that outgrows the host fails alone, and every
job prints its peak memory. The jobs call `bun x --no-install` for chex, rig and diet, so a repo
that lacks one of them fails the job, and bun never downloads a package of that name from npm. A
repo that takes the baseline installs `@zgeoff/chex`, `@zgeoff/rig` and `@zgeoff/diet`, and
`chex init` refuses to write the `extends` line until it does. The commits job lints with
`@commitlint/cli` and `@zgeoff/commitlint-config`, and in a repo that lacks either one it prints a
notice and passes.

## The related tests

The chex-test job runs unit tests only, through `rig related`, which leaves out the lane files that
[rig's lane table](./rig.md#the-lane-table) names. It picks the tests in this order:

1. The test beside each changed file, and each changed test file.
2. For a changed file under a `test-utils/` folder, each unit test that imports the file, directly
   or through other files, with the fewest files between them first. Bun resolves each import as the
   test run would, so an import through another package's export counts.
3. For a changed `bunfig.toml`, or a bunfig that `rig.config.ts` names, the unit tests that run
   under it, taken from each package in turn: the first test of each package, then the second, and
   so on. A bunfig reaches its tests through their run, never through an import, and a broken
   preload fails any test under it.
4. For a changed file under `test-utils/` that no unit test imports, such as a preload, the tests
   under the bunfig that a test beside the file would run under, taken the same way.

The job runs the first 50 test files in that order and prints how many it leaves to CI. It prints
each test it runs with the reason rig chose the test. When the changed files reach no unit test, it
prints that and passes.

Each test runs under the bunfig that [The bunfig of each test](./rig.md#the-bunfig-of-each-test)
gives it.

The job passes `bun test` the [worker count](./memory-caps.md#the-worker-count) as `--parallel`,
with `--no-isolate`, so the files of a worker share one `globalThis`, as they do in the repo's own
test run. With one worker, the job raises the per-test timeout, because a host with one worker runs
each file slower than CI does. `rig unit` keeps the default timeout of `bun test` on every host.

## The type check

`chex typecheck` reads the files the branch changes or deletes since its merge base with origin's
default branch, the base the other branch checks use, and picks one of three runs:

| The branch changes                                                                         | chex typecheck runs                                           |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| no code, JSON or lockfile, and no file that `globalDependencies` in the turbo config lists | nothing, and it passes                                        |
| code or JSON only inside workspace packages, in a repo it can narrow                       | the `typecheck` script, with turbo narrowed to those packages |
| anything else that a typecheck reads                                                       | the whole `typecheck` script, as `bun run typecheck`          |

chex counts each `.ts`, `.tsx`, `.mts`, `.cts`, `.js`, `.jsx`, `.mjs` and `.cjs` file as code. The
JSON it counts includes a `tsconfig`, a `package.json` and a file that code imports. It counts the
lockfile because the lockfile pins the version of each package's types.

A repo can be narrowed when its `typecheck` script holds `turbo run typecheck` once and only
printable ASCII, the repo has no `pretypecheck` or `posttypecheck` script, turbo is installed,
`turbo ls` lists two or more packages, and chex can read and parse the turbo config when the repo
has one. chex reads `turbo.json`, or `turbo.jsonc` when the repo has no `turbo.json`, as turbo does.
In such a repo, chex adds a `--filter=...<package>` to that `turbo run typecheck` for each package
that holds a changed file, so turbo checks the package and every package that depends on it. The
rest of the script runs as it is, such as nixie's root `tsrs` pass and its worker count. In tools
and wringer, whose scripts run `bun run --filter '*' typecheck`, a change to a type file runs the
whole script.

chex picks the whole run itself when the branch changes one of these, because turbo's own selection
misses them:

- a file outside every workspace package, such as a root `tsconfig.json`, the root `package.json`,
  `bun.lock`, `turbo.json` or a root script; turbo selects no package for a change to the root
  `package.json` alone;
- a file that `globalDependencies` lists, even inside a package; turbo selects only the package that
  holds it.

It also runs the whole script when it cannot read the branch's files, such as with no origin to
compare with, or when the turbo config does not parse. chex prints one line that names the run it
picked and why, before the typecheck's own output.

## Keeping whole-repo runs in CI

A whole-repo `lint` or `typecheck` is slow and large on a small host, and the push hook already
lints the branch's files and type-checks the changed packages. `chex ci-only` keeps a person or an
agent from starting the whole-repo run by hand. A repo puts it at the front of the script's command,
after `--`:

```json
{
  "scripts": {
    "lint": "chex ci-only lint -- oxlint",
    "typecheck": "chex ci-only typecheck -- tsgo --noEmit"
  }
}
```

`chex ci-only` runs the command after `--` and exits with its code, or exits 1 with a one-line
refusal. It runs the command when any of these holds, checked in this order:

- the `CI` variable is set, as GitHub Actions sets it. chex reads nothing else first, so CI needs
  neither git nor a readable folder;
- `CHEX_ALLOW_CI_ONLY=1` is set. The `chex-typecheck`, `chex-deadcode` and `chex-verify-lint` jobs
  set it, and so does `chex typecheck` for its narrowed run, so the baseline runs the scripts as
  before. The whole-repo fallback of `chex typecheck` passes its own environment on, so a person who
  runs `chex typecheck` by hand gets the script's refusal. A person sets the variable to run the
  whole repo once;
- the script runs from a workspace package's own folder. bun starts a script in the folder of the
  `package.json` that holds it, and chex asks whether a `package.json` above that folder lists it
  under `workspaces`. The workspace root is not a package, wherever it sits in the repo;
- the run is scoped, and chex can prove the scope. For `lint`, every path argument must exist and
  sit strictly inside the script's folder, so `.`, the repo root by its full path and a path above
  the folder do not count. A word that follows a flag chex does not know is that flag's value, not a
  path, so `--config 'lint config.json'` is no scope. chex knows the flags of oxlint that take no
  value, such as `--fix` and `--quiet`. For `typecheck`, every `--filter <package>` or
  `-F <package>` must be the exact name of a package in the workspace, so `'*'`, `!pkg`, `...pkg`
  and a path name no package.

When the run is filtered, chex passes `--filter` on to the command, so a tool that does not know the
flag fails and never runs on the whole repo. The one exception is a command that checks the folder
it runs in: `tsgo` and `tsc`, which is what `chex init` writes. chex runs it once in the folder of
each filtered package, with the filter removed.

A refusal names only a scoped run that works for the script it came from. When the arguments reach
chex, it suggests `bun run typecheck --filter <package>` or `bun run lint <file>...`. When they do
not, as in a chained script, it suggests running `bun run typecheck` in the package's folder (a
package that defines no such script has none to run), or `bun x oxlint <file>...` for lint.

`bun run <script> <args>` appends the arguments to the end of the script. Put the real command last,
after `--`, so the arguments land in its argv and `chex` sees them. chex tells the caller's
arguments from the script's own by the script text in `npm_lifecycle_script`: it splits the words
after the last `chex ci-only <check> --` as a shell does, understanding quotes, and the words after
those are the caller's. When the command holds shell syntax that chex cannot split, such as `$PWD`,
a glob, `&&` or a pipe, chex counts no word as the caller's, so the run counts as unscoped. Keep the
command to plain words and quoted values.

The guarded command goes last in the script. A step that must run after it goes in the
`post<script>` script, such as `postlint`, since `bun run lint` runs it. A step that runs first goes
before the command: `bun run build && chex ci-only typecheck -- tsgo --noEmit`. `chex ci-only` with
no command after `--` is a usage error, because a gate in front of the command never sees the
caller's arguments and so could not tell a scoped run from a whole-repo one.

## Limits of the baseline

The file list comes from the checked-out branch. `git push origin <other-branch>` lints and tests
the checked-out branch's files, not the pushed branch's, and CI catches what the hook skips.

A job that a repo adds in its `lefthook.yml` runs before the uncommitted check, so it can read an
uncommitted copy of a file the branch changes.

To change what the `format:check`, `typecheck` and docs jobs run, edit the package script that each
job calls. The other jobs call their programs directly, so a repo can only swap one for a job of its
own, as the next paragraph says.

lefthook 2.2.2 lets a job of an extended file replace the job of the same name in the repo's
`lefthook.yml`. So each baseline job has a name that starts with `chex-`, and a repo's own job of
any other name runs beside the baseline's. To run its own job in place of a baseline job, such as a
typecheck under a lower memory cap, a repo lists the baseline job's name under the hook's
`exclude_tags`, which lefthook matches against job names too:

```yaml
pre-push:
  exclude_tags:
    - chex-typecheck
  jobs:
    - name: typecheck
      run: bun run typecheck:low-memory
```
