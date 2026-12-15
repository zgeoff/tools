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

Take the pre-push baseline:

```yaml
# lefthook.yml
extends:
  - node_modules/@zgeoff/chex/lefthook.yml
```

When you run several checks, chex prints `cleared: <check>` or `bounced: <check>` for each. It exits
2 if any check can't run. Otherwise, it exits 1 if any check finds a fault or 0 if all pass.

## Features

- **Docs that read well:** `prose`, `length`,
  `links`, `readmes` and `skill` catch banned words, broken links and READMEs that ramble.
- **Clean pushes:** `commits` and `local-paths`
  stop a bad commit message or your home folder from leaving the machine.
- **Tests that behave:** `test-timeouts` and `test-layout` keep
  timeouts in their lane and tests where they belong.
- **Clean boundaries:** `name-leaks` keeps a
  feature's or a service's name out of the folders that must not know it.
- **Honest CI:** `workflows` lints workflows, `ci-plan` plans CI checks, and `ci-only` guards
  whole-repo lint and typecheck runs.
- **Lean dependencies:**
  `dependency-gates` reports stale dependency age excludes, overrides and audit ignores.
- **PR descriptions:** `pr-body` holds a description to
  the PR template.

## Documentation

Run `bun x chex` to list the checks. Follow the [pre-push setup](../../docs/runbooks/downstream-repo-setup.md) or browse the [docs](../../docs/README.md).
