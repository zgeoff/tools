<div align="center">
  <h1>@zgeoff/chex</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/chex"><img src="https://img.shields.io/npm/v/@zgeoff/chex" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a> •
    <a href="../../docs/architecture/pre-push-baseline.md">The pre-push baseline</a>
  </p>
</div>

Run each shared check of a zgeoff repo as one subcommand, and take the lefthook pre-push baseline
that calls them with one `extends` line.

Each check prints its own findings, then `cleared: <check>` when it passes or `bounced: <check>`
when it fails, so a run of several checks names each one that failed. To start, run `chex init`,
then `chex length links`.

## Install

```sh
bun add -d @zgeoff/chex @zgeoff/rig @zgeoff/diet @commitlint/cli @zgeoff/commitlint-config
bun x --no-install chex init
```

`chex` runs under Bun. The baseline runs the related tests through [`@zgeoff/rig`](../rig/README.md)
and each job under the memory cap of [`@zgeoff/diet`](../diet/README.md), so a repo that takes it
installs both, and `chex init` fails until it does. `chex commits` lints commit messages with
`@commitlint/cli` and `@zgeoff/commitlint-config`; in a repo that lacks either one, it prints a
notice and passes.

## Commands

`chex <check>...` runs each check in turn, even after one bounces, and exits with the highest exit
code among them: 0 when each clears, 1 when a check finds a fault, and 2 when a check cannot run.
chex also exits 2 for a check that throws or exits with any other code, such as 127 for a missing
program. `chex <check> <args...>` hands the arguments to that one check.

The docs checks read the repo's READMEs, its `docs/` tree and its skills:

| Check     | Fails on                                                                                                                                  | Arguments      |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| `prose`   | banned words, process residue and over-long paragraphs                                                                                    | the paths      |
| `length`  | a README over its line limit, and warns on a doc over its cap                                                                             | none           |
| `links`   | a relative link or anchor that does not resolve                                                                                           | the paths      |
| `readmes` | a README of none of the [five kinds](https://github.com/zgeoff/skills/blob/main/skills/docs-writing/references/readmes.md#the-five-kinds) | none           |
| `vision`  | a missing `docs/vision.md`, or one past 60 lines                                                                                          | none           |
| `skill`   | a skill's frontmatter, its word limit, a link with a line anchor, and a coined term such as "the unit limit"                              | the skill dirs |

The repo checks read the branch, the pushed commits and the repo's config:

| Check              | Fails on                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Arguments                                                       |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| `commits`          | a pushed commit whose message fails `@zgeoff/commitlint-config`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `--pushed-refs`                                                 |
| `local-paths`      | a line a pushed commit adds that holds the home folder or the host name                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `--pushed-refs`                                                 |
| `test-timeouts`    | a `bun test` timeout above its lane's limit, in a script or a `bunfig.toml`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | none                                                            |
| `lint-overrides`   | an oxlint config that turns a `zgeoff/*` rule, `consistent-type-assertions` or `ban-ts-comment` off or down to a warning; it starts from each file or link named `.oxlintrc*.json` or `.jsonc`, and from each path that a `package.json` script passes to `oxlint` with `-c` or `--config`; it reads the file that each path reaches through links, whatever that file is named, and the files that it extends by a path; it also reports an `oxlint.config.ts` or `.mts`, a config in code, and a config that HEAD does not hold as a plain file or that does not parse | none                                                            |
| `test-layout`      | a test folder, file name or import outside [the test layout](../../docs/guides/test-layout.md); test code includes a relative `[test] preload` file, a `.nix`-only `tests/` folder and a private workspace that only test code imports                                                                                                                                                                                                                                                                                                                                   | none                                                            |
| `workflows`        | nothing: it prints each fault of the shared workflow lint, and fails when there is one                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | the paths                                                       |
| `dependency-gates` | a stale age-gate exclude, an override or an audit ignore that nothing needs, a first-party package with no age-gate exclude, or a pinned release younger than the age gate ([details](../../docs/architecture/dependency-updates.md#the-dependency-gates-check))                                                                                                                                                                                                                                                                                                         | none                                                            |
| `uncommitted`      | a file the branch changes that holds a change the push does not send                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | none                                                            |
| `pr-body`          | a PR description with a heading, a label, a code block or a prose-check commit that the [PR template](../../.github/PULL_REQUEST_TEMPLATE.md) doesn't allow ([details](../../docs/architecture/pr-body-check.md))                                                                                                                                                                                                                                                                                                                                                        | `--body-file`, then `--base` and `--head` for the commit checks |

With no path, `prose` and `links` read every README outside `.claude/` and `.agents/`, every file
under `docs/`, each spike's `results.md`, and the Markdown under `.agents/skills/`,
`.claude/skills/`, `skills/` and `sync/skills/`. `--pushed-refs` reads the refs a push sends from
stdin, as a pre-push hook gets them; without it, `commits` and `local-paths` read the branch's
commits since its base.

Some docs checks skip files even when you name them:

- `prose` needs `perl` and a `git` with PCRE, and fails with exit 2 when it lacks one.
- `prose` skips the `docs-writing`, `project-docs-writing`, `skill-writing` and `deslop` skills
  under `.agents/skills/`, `.claude/skills/`, `skills/` and `sync/skills/`, which hold the banned
  patterns as examples.
- `links` skips `project-docs-writing` under `.agents/skills/` and `.claude/skills/`, and
  `docs-writing` and `skill-writing` under `.agents/skills/`, `.claude/skills/` and `sync/skills/`,
  which link to placeholder targets as examples.
- `prose`, `links`, `readmes` and `skill` skip each file that `.gitattributes` marks
  `linguist-vendored`.

`chex init` writes the `extends` line and a
[`chex-baseline` job](../../docs/architecture/pre-push-baseline.md#a-checkout-without-the-baseline)
into `lefthook.yml`, adds a `check:docs` script of `chex prose length links readmes skill` when the
repo has none, and changes nothing on a second run. `chex ci-plan` plans a run of `bun-checks`.

## The pre-push baseline

A repo's `lefthook.yml` takes the baseline with one line, which `chex init` writes:

```yaml
extends:
  - node_modules/@zgeoff/chex/lefthook.yml
```

Its jobs, [each described here](../../docs/architecture/pre-push-baseline.md), call `chex <check>`,
`bun run check:docs`, `rig related` and the repo's own `format:check` and `typecheck` scripts.
