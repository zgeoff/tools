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

Each check prints its findings, then `cleared: <check>` or `bounced: <check>`.

## Install

```sh
bun add -d @zgeoff/chex @zgeoff/rig @zgeoff/diet @commitlint/cli @zgeoff/commitlint-config
bun x --no-install chex init
```

`chex` runs under Bun. The pre-push baseline runs the related tests through
[`@zgeoff/rig`](../rig/README.md) and each job under the memory cap of
[`@zgeoff/diet`](../diet/README.md), so a repo installs both, and `chex init` fails until it does.
In a repo that lacks `@commitlint/cli` or `@zgeoff/commitlint-config`, `chex commits` prints a
notice and passes.

## Commands

`chex <check>...` runs each check in turn, even after one fails, and exits with the highest exit
code among them: 0 when each passes, 1 when a check finds a fault, and 2 when a check cannot run.
chex also exits 2 for a check that throws or exits with any other code, such as 127 for a missing
program. `chex <check> <args...>` hands the arguments to that one check.

Run these docs checks on a repo's READMEs, its `docs/` tree and its skills:

| Check     | Fails on                                                                                                                                  | Arguments      |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| `prose`   | banned words, notes about how the doc was made and over-long paragraphs (needs `perl` and a `git` with PCRE, else exit 2)                 | the paths      |
| `length`  | a README over its line limit, and warns on a doc over its cap                                                                             | none           |
| `links`   | a relative link or anchor that does not resolve                                                                                           | the paths      |
| `readmes` | a README of none of the [five kinds](https://github.com/zgeoff/skills/blob/main/skills/docs-writing/references/readmes.md#the-five-kinds) | none           |
| `vision`  | a missing `docs/vision.md`, or one past 60 lines                                                                                          | none           |
| `skill`   | a skill's frontmatter, its word limit, a link with a line anchor, and a made-up label for a rule, such as "the unit limit"                | the skill dirs |

Run these repo checks on the branch, the pushed commits and the repo's config:

| Check              | Fails on                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Arguments                                                       |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `commits`          | a pushed commit whose message fails `@zgeoff/commitlint-config`                                                                                                                                                                                                                                                                                                                                                                                                                                           | `--pushed-refs`                                                 |
| `local-paths`      | a line a pushed commit adds that holds the home folder or the host name                                                                                                                                                                                                                                                                                                                                                                                                                                   | `--pushed-refs`                                                 |
| `test-timeouts`    | a `bun test` timeout above its lane's limit, in a script or a `bunfig.toml`                                                                                                                                                                                                                                                                                                                                                                                                                               | none                                                            |
| `lint-overrides`   | an oxlint config that turns a `zgeoff/*` rule, `consistent-type-assertions` or `ban-ts-comment` off or down to a warning, a config in code (`oxlint.config.ts` or `.mts`), or a config that the last commit does not hold as a plain file or that does not parse; it reads each file or symlink named `.oxlintrc*.json` or `.oxlintrc*.jsonc`, each path a `package.json` script gives `oxlint` with `-c` or `--config`, the file each symlink reaches, and each file a config extends by a relative path | none                                                            |
| `test-layout`      | a test folder, file name or import outside [the test layout](../../docs/guides/test-layout.md), where test code covers a relative `[test] preload` file, a `.nix`-only `tests/` folder and a private workspace that only test code imports                                                                                                                                                                                                                                                                | none                                                            |
| `workflows`        | nothing: it prints each fault of the shared workflow lint, and in a repo that calls the shared `checks.yml` each break of the [ci-design](https://github.com/zgeoff/skills/blob/main/skills/ci-design/SKILL.md) rules, and fails when there is one                                                                                                                                                                                                                                                        | none                                                            |
| `dependency-gates` | a stale age-gate exclude, an override or an audit ignore that nothing needs, a first-party package with no age-gate exclude, or a pinned release younger than the age gate ([details](../../docs/architecture/dependency-updates.md#the-dependency-gates-check))                                                                                                                                                                                                                                          | none                                                            |
| `ci-only`          | a whole-repo `lint` or `typecheck` outside CI and the push hook; a repo puts it before the real command of its script ([details](../../docs/architecture/pre-push-baseline.md#keeping-whole-repo-runs-in-ci))                                                                                                                                                                                                                                                                                             | `lint` or `typecheck`, then `--` and the command                |
| `uncommitted`      | a file the branch changes that has an uncommitted edit, which the push does not send                                                                                                                                                                                                                                                                                                                                                                                                                      | none                                                            |
| `typecheck`        | the repo's `typecheck` script, which it runs only over the packages the branch changes and the packages that depend on them, or over the whole repo when it cannot narrow the run, and skips when the branch changes no file a typecheck reads ([details](../../docs/architecture/pre-push-baseline.md#the-type-check))                                                                                                                                                                                   | none                                                            |
| `pr-body`          | a PR description with a heading, a label or a code block that the [PR template](../../.github/PULL_REQUEST_TEMPLATE.md) doesn't allow, or a Deslop or Cold read line with a commit hash the branch lacks or a later doc change outdates ([details](../../docs/architecture/pr-body-check.md))                                                                                                                                                                                                             | `--body-file`, then `--base` and `--head` for the commit checks |

With no path, `prose` and `links` read every README outside `.claude/` and `.agents/`, every file
under `docs/`, each spike's `results.md`, and the Markdown under `.agents/skills/`,
`.claude/skills/`, `skills/` and `sync/skills/`. `--pushed-refs` reads the refs a push sends from
stdin, as a pre-push hook gets them; without it, `commits` and `local-paths` read the branch's
commits since its base.

Some docs checks skip files even when you name them:

- `prose` skips the `docs-writing`, `project-docs-writing`, `skill-writing` and `deslop` skills
  under `.agents/skills/`, `.claude/skills/`, `skills/` and `sync/skills/`, because those skills
  hold the banned patterns as examples.
- `links` skips `project-docs-writing` under `.agents/skills/` and `.claude/skills/`, and
  `docs-writing` and `skill-writing` under `.agents/skills/`, `.claude/skills/` and `sync/skills/`,
  because those skills link to placeholder targets as examples.
- `prose`, `links`, `readmes` and `skill` skip each file that `.gitattributes` marks
  `linguist-vendored`.

`chex init` writes the `extends` line and a
[`chex-baseline` job](../../docs/architecture/pre-push-baseline.md#a-checkout-without-the-baseline)
into `lefthook.yml`, adds a `check:docs` script of `chex prose length links readmes skill` when the
repo has none, and changes nothing on a second run. `chex ci-plan` plans a `bun-checks` run, and
`--json` prints the [`.github/ci.yml`](../../docs/guides/ci-settings.md) plan.

## The pre-push baseline

Add one line to a repo's `lefthook.yml` to take the baseline; `chex init` writes it:

```yaml
extends:
  - node_modules/@zgeoff/chex/lefthook.yml
```

The baseline's jobs, which [its doc](../../docs/architecture/pre-push-baseline.md) lists, call chex,
rig, the linters and the repo's `format:check`, `typecheck` and `check:docs` scripts.
