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

**chex** runs every shared check of my repos, one subcommand each.

## Install

```sh
bun add -d @zgeoff/chex @zgeoff/rig @zgeoff/diet @commitlint/cli @zgeoff/commitlint-config
bun x --no-install chex init
```

`chex init` adds the pre-push baseline to `lefthook.yml` and a `check:docs` script.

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

Take the pre-push baseline:

```yaml
# lefthook.yml
extends:
  - node_modules/@zgeoff/chex/lefthook.yml
```

Each check prints its findings, then `cleared: <check>` or `bounced: <check>`. chex exits 0 when
every check passes, 1 on a fault, and 2 when a check can't run.

## Features

- **[Docs that read well](../../docs/architecture/chex.md#running-checks):** `prose`, `length`,
  `links`, `readmes`, `vision` and `skill` catch banned words, broken links and READMEs that ramble.
- **[Clean pushes](../../docs/architecture/chex.md#running-checks):** `commits` and `local-paths`
  stop a bad commit message or your home folder from leaving the machine.
- **[Tests that behave](../../docs/guides/test-layout.md):** `test-timeouts` and `test-layout` keep
  timeouts in their lane and tests where they belong.
- **[Clean boundaries](../../docs/architecture/chex.md#the-name-leaks-check):** `name-leaks` keeps a
  feature's or a service's name out of the folders that must not know it.
- **[Honest CI](../../docs/architecture/pre-push-baseline.md#keeping-whole-repo-runs-in-ci):**
  `workflows`, `ci-only` and `ci-plan` lint workflows and keep whole-repo runs in CI.
- **[Lean dependencies](../../docs/architecture/dependency-updates.md#the-dependency-gates-check):**
  `dependency-gates` drops every exclude, override and audit ignore that guards nothing.
- **[PR descriptions](../../docs/architecture/pr-body-check.md):** `pr-body` holds a description to
  the PR template.

## Documentation

Read [every check](../../docs/architecture/chex.md) and
[the pre-push baseline](../../docs/architecture/pre-push-baseline.md), or the
[docs](../../docs/README.md).
