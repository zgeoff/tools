# Agent Guidelines

This repo is tools, the shared tooling for every zgeoff repo. It publishes the `@zgeoff/*` packages
to npm, and it holds the files that repo-sync copies into each other repo.

## Vision

Aim every design, build and review decision at these goals:

- tools makes every zgeoff repo work the same way, so an agent that knows one repo knows them all.
- A fix to the shared tooling reaches every repo from one pull request here.
- When agents keep making a mistake, it becomes a check here, and the check's error says how to fix
  it.
- Each package stands on its own: anyone can install it from npm and use it outside these repos.

## Required reading

The rules a task needs are not repeated here. Load the skill for the work before starting it.

| Skill           | Source                                                                             | Load before                                                                                 |
| --------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `code-style`    | [`code-style`](https://github.com/zgeoff/skills/tree/main/skills/code-style)       | writing, reviewing, or renaming any TypeScript — the function-naming role table lives there |
| `testing`       | [`testing`](https://github.com/zgeoff/skills/tree/main/skills/testing)             | designing, writing, or reviewing tests                                                      |
| `docs-writing`  | [`docs-writing`](https://github.com/zgeoff/skills/tree/main/skills/docs-writing)   | writing or editing any committed prose: READMEs, this file, skills                          |
| `skill-writing` | [`skill-writing`](https://github.com/zgeoff/skills/tree/main/skills/skill-writing) | writing or editing a skill                                                                  |
| `ci-design`     | [`ci-design`](https://github.com/zgeoff/skills/tree/main/skills/ci-design)         | adding, changing, or reviewing a workflow, a job, or a trigger                              |
| `cold-read`     | [`cold-read`](https://github.com/zgeoff/skills/tree/main/skills/cold-read)         | checking a skill you wrote or changed, before its PR                                        |
| `deslop`        | [`deslop`](https://github.com/zgeoff/skills/tree/main/skills/deslop)               | editing the prose of a skill you wrote or changed, before its PR                            |

Load each skill from your agent's own install, since this repo keeps no copy of them. To change a
skill, load it from a zgeoff/skills checkout, as [Skill changes](#skill-changes) says.

## Skill changes

Skill text lives in zgeoff/skills, so edit a skill in a checkout of that repo and open its PR there.
Then:

1. Load the `skill-writing`, `cold-read` and `deslop` skills from that checkout.
2. Do every step in the "Check it" section of its skill-writing. In its last step, you fill in the
   `## Checks` section of the PR template.

## Repo structure

tools is one Bun workspace.

```text
packages/           the @zgeoff/* packages; release-please versions each one and publishes the
                    public ones to npm
sync/               a private workspace; its src/ holds the sources that repo-sync delivers, listed
                    in sync/manifest.json; an edit there reaches every repo that takes the entry,
                    as docs/architecture/repo-sync.md describes; the folders below sit in its src/
  workflow-callers/ workflow stubs that call this repo's reusable workflows, all opt-in but the
                    repo-sync guard, the PR-body check and the PR-title check
  hooks/            the agent hooks' start-up stub that the hook-start entry delivers
  deadcode/         the knip runner that the opt-in knip-runner entry delivers
  skill-gate/       the skill gate's rules, which repo-sync writes to .claude/skill-gate.json in
                    each repo its except list leaves out; this repo keeps its own copy there,
                    with a gate of its own on TypeScript, and check:sync fails when the copy lacks
                    a shared gate
scripts/            a private workspace; its src/ holds the step scripts that this repo's workflows
                    run, one folder per area, and the shell scripts that repo-sync and the release
                    job run; tests sit beside them; a reusable workflow downloads each step script
                    as it is, so a step script imports no package, and a step that needs one runs a
                    chex subcommand from npm
.github/workflows/  this repo's CI, release and sync dispatch, and the reusable workflows that other repos call:
                    bun-checks, checks, pr-gate and pick-tests, repo-sync and its guard,
                    audit-fix, release-please, npm-publish, release-assets, the paths-changed gate, and
                    the PR-body and PR-title checks; pr.yml and main.yml run this repo's own CI, as
                    docs/architecture/overview.md#pull-request-and-main-checks describes
```

A manifest entry can name a source outside `sync/`. `.github/PULL_REQUEST_TEMPLATE.md`,
`.github/ISSUE_TEMPLATE/` and `.editorconfig` ship to other repos too, so an edit to one of them
changes every repo that takes it. Change skill text in zgeoff/skills, as
[Skill changes](#skill-changes) says.

## Packages

- Every external version lives once, in the root `workspaces.catalog`. A package writes `"catalog:"`
  for an external dependency and `"workspace:*"` for an internal one.
- Pin exact versions, with no `^` or `~` ranges. `bun add` saves exact versions, so the rule covers
  hand-written edits.

## Commands

- `bun install` builds no package in CI. `prepare` only installs the git hooks. Outside CI,
  `postinstall` builds `@zgeoff/agent-hooks`, because the hook stub in `.claude/hooks/` loads its
  `dist/`. A package's `bin` that points at `dist/` gets no launcher in `node_modules/.bin` from the
  install that builds it, only from a later `bun install`. Nothing in this repo runs such a
  launcher: `format` and `format:check` run `format-codemod` from `src/cli.ts`, and the hook stub
  loads the `agent-hooks` `dist/` file itself. `bun run typecheck`, `bun run lint:full` and the
  pre-push hook run `bun run build` first, since packages import each other's `dist/` types.
  `bun run lint`, `lint:fix`, the pre-commit oxlint job and every `test*` script run
  `bun run build:rig` first, because oxlint loads `rig.config.ts` under Node. A `build:<package>`
  script builds one package unless `dist/.build-complete` exists. That marker is the last file a
  build writes and each build starts by deleting `dist/`, so a build that stopped part way builds
  again. A script that needs another package's `dist/` builds it first.
  `bun run check:build-scripts` fails when one of those package scripts or hooks loses its build,
  and CI runs it. The pack job builds every package once before it packs the first one, and its own
  tests cover that build.
- Rerun the test files you're working on by naming them: `bun run test <file>`, after `git add` on a
  new test file. The pre-push hook runs the related tests of the files you push, so don't run
  `bun run test:related` by hand first. Leave folders, lanes and whole suites to CI, because on a
  small host they are slow and can time out tests your change didn't break. Outside CI, rig refuses
  to run a folder, a lane or the whole suite (`bun run test` with no file). Expect a related run to
  take seconds to a minute or two. When one runs longer, stop it and report it as friction.
  `bun run test` runs `rig unit`, which refuses a run with no file outside CI. With a file, it hands
  `bun test` this host's worker count and leaves out every lane in `rig.config.ts` and its built-in
  table. The other lanes have their own scripts: `bun run test:host`, `bun run test:e2e` and
  `bun run test:browser`, which need no ignore list. Run tests from the repo root: the jest-extended
  preload is in the root `bunfig.toml`, so a run from a package folder lacks the extra matchers. The
  workflow-lint tests run `actionlint`, so put it on the `PATH` first: the pinned build lands in
  `<dir>/actionlint-bin` after
  `PART=all RUNNER_TEMP=<dir> GITHUB_PATH=<dir>/path bun run ci:install-tool actionlint`.
- `bun run format` fixes formatting.
- lefthook fixes the staged files before a commit. Before a push, it runs the chex baseline, which
  lints the files you changed, typechecks, runs their related tests and runs the docs checks, and
  then this repo's own checks. Fix what it reports. Run the docs checks when a skill you load says
  to. CI runs the rest.
- A bare `bun run lint` or `bun run typecheck` refuses outside CI. To check your work before a push,
  lint named files with `bun run lint <file>...`, or run `bun run typecheck` in one package's
  folder. The pre-push hook lints the files you changed with oxlint, and its typecheck job sets the
  `CHEX_ALLOW_CI_ONLY` override, so the hook still runs both.
- `bun run lint` is plain oxlint. `bun run lint:full` adds the type-aware pass and its type check.
  oxlint runs those two through `tsrs-lint`, which the `tsrs` package ships and oxlint finds on its
  own, in tsgolint's place, because stock tsgolint runs out of memory under 2 GiB on impz. The
  script sets `TSRS_FAST=1`, tsrs's fast mode. `lint:full` is CI-only: never run it locally.
- `bun run typecheck` runs `tsrs --fast` per workspace and over the root `rig.config.ts` and
  `.claude/hooks/`. CI runs it beside `lint:full`, and when the two type checks disagree, `tsrs` is
  right.
- `bun run check:sync` checks `sync/manifest.json` against the rules repo-sync assumes, and
  `sync/repos.json` against the manifest's entry names. Run it after you change the manifest, the
  registry or a file an entry lists. CI runs it, and the pre-push hook does not.
- Run `bun run check:release-workflow` after you change the shared release job in
  `.github/workflows/release-please.yml` or a dependency between workspace packages. It fails when
  that job lacks its `release` environment, its tag gate or its single release-please step. It also
  fails on a dependency cycle between the workspace packages, in any dependency field, because a
  cycle stops release-please. It reads no other workflow. CI and the pre-push hook run it. To fix a
  failure, edit the job or the package dependencies.
- `bun run check:package-deps` fails when a public package's published source, by its `files` list,
  imports a package that its `package.json` lists only in `devDependencies`, or not at all, because
  a consumer installs neither. It skips a package whose build bundles its imports. CI and the
  pre-push hook run it.
- `bun run check:chex-pin` fails when no custom manager in `renovate.json` captures the chex release
  that `.github/workflows/bun-checks.yml`, `.github/workflows/checks.yml`,
  `.github/workflows/pick-tests.yml` or `.github/workflows/pr-body-check.yml` pins, which Renovate
  then never bumps. CI runs it.
- `bun run check:repo-sync-workflows` checks the stub `sync/src/repo-sync.yml` against
  `.github/workflows/repo-sync.yml`: two dispatches of different tools commits get two concurrency
  groups, the sync job queues every waiting run, the stub grants every permission a job asks for,
  and the alarm job asks for `actions: read`. CI and the pre-push hook run it.
- `bun run check:lefthook-guard` checks that `lefthook.yml` holds the `chex-baseline` job that
  `chex init` writes. CI and the pre-push hook run it.
- `bun run check:baseline-jobs` runs each job of `packages/chex/lefthook.yml` in a sandbox and fails
  a job that keeps git's repository variables or breaks the behaviour its case expects. CI runs it.
- `bun run check:test-layout` runs `chex test-layout`, which fails a test folder, a test helper or a
  helper import outside the layout that the `testing` skill sets. CI runs it.
- `bun run check:tracked-links` fails a tracked link that, through any other tracked links, reaches
  neither a tracked file nor a folder that holds one, since that link breaks in a fresh clone. It
  reads the git index, so stage a change before you run it. CI runs it.
- `bun x chex workflows` runs the shared workflow lint over the workflows HEAD holds, so commit a
  workflow change before you run it. CI runs it. `bun run check:docs` runs the docs checks that this
  repo takes, which the pre-push hook and CI run too.
