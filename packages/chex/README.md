<div align="center">
  <h1>@zgeoff/chex</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/chex"><img src="https://img.shields.io/npm/v/@zgeoff/chex" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**chex** runs every shared check of my repos, one subcommand each.

## Install

```sh
bun add -d @zgeoff/chex @zgeoff/rig @zgeoff/diet @commitlint/cli @zgeoff/commitlint-config
bun x --no-install chex init
```

`chex init` adds the pre-push baseline to `lefthook.yml` and adds `check:docs` if it is missing.

## Usage

Check the docs:

```sh
bun x chex prose length links readmes skill
```

Check one file:

```sh
bun x chex prose README.md
```

Check a PR description before you open it:

```sh
bun x chex pr-body --body-file pr.md --base main --head HEAD
```

Open or edit a PR with its title and body checked first:

```sh
bun x @zgeoff/chex pr create --title "feat(upload): retry a refused upload" --body-file pr.md
bun x @zgeoff/chex pr edit 12 --body-file pr.md
```

Take the pre-push baseline:

```yaml
# lefthook.yml
extends:
  - node_modules/@zgeoff/chex/lefthook.yml
```

`chex pr create` and `chex pr edit` take the flags of `gh pr create` and `gh pr edit`. They check
the title with the commitlint your repo installs and the shared `@zgeoff/commitlint-config`, and the
body with `pr-body` and the branch's git facts. When both pass, they run the same `gh` command with
your flags and return its exit code. When a check finds a fault, they print every fault to stderr,
exit 1 and run no `gh`. A create needs `--title` and a body from `--body-file` or `--body`, and
refuses `--fill`, `--web` and the other flags that leave the text out. An edit checks only the title
or body it sets. When a check can't run, such as commitlint missing, chex prints a notice and goes
on to `gh`, since CI checks the PR too.

When you run several checks, chex prints `cleared: <check>` or `bounced: <check>` for each. It exits
2 if any check can't run. Otherwise, it exits 1 if any check finds a fault or 0 if all pass.

## Features

- **Docs that read well:** `prose`, `length`, `links`, `readmes` and `skill` catch banned words,
  broken links and READMEs that ramble.
- **Clean pushes:** `commits` and `local-paths` stop a bad commit message or your home folder from
  leaving the machine.
- **Tests that behave:** `test-timeouts` and `test-layout` keep timeouts in their lane and tests
  where they belong.
- **Clean boundaries:** `name-leaks` keeps a feature's or a service's name out of the folders that
  must not know it.
- **Honest CI:** `workflows` lints workflows, `ci-plan` plans CI checks, and `ci-only` guards
  whole-repo lint and typecheck runs.
- **Lean dependencies:** `dependency-gates` reports stale dependency age excludes, overrides and
  audit ignores.
- **PR descriptions:** `pr-body` holds a description to the PR template.
- **PRs that open green:** `pr create` and `pr edit` check the title and body before `gh` sends
  them.

## Documentation

Run `bun x chex` to list the checks. Follow the
[pre-push setup](../../docs/runbooks/downstream-repo-setup.md) or browse the
[docs](../../docs/README.md).
