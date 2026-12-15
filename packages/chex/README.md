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

**chex** runs every check shared across my repos, with one subcommand per check.

## Install

```sh
bun add -d @zgeoff/chex @zgeoff/rig @zgeoff/diet @commitlint/cli @zgeoff/commitlint-config
bun x --no-install chex init
```

Run `chex init` to add the pre-push baseline to `lefthook.yml`. If `check:docs` is missing, Chex
adds it too.

## Usage

Run the docs checks together.

```sh
bun x chex prose length links readmes skill
```

To check the prose in one file, pass its path.

```sh
bun x chex prose README.md
```

Before opening a pull request, check its description.

```sh
bun x chex pr-body --body-file pr.md --base main --head HEAD
```

To run the shared pre-push checks, extend the baseline in `lefthook.yml`.

```yaml
# lefthook.yml
extends:
  - node_modules/@zgeoff/chex/lefthook.yml
```

When you run several checks, chex prints `cleared: <check>` or `bounced: <check>` for each. Chex
exits with code `2` if any check can't run, `1` if all checks run and any finds a fault, or `0` if
all pass.

## Features

- **Documentation:** Use `prose`, `length`, `links`, `readmes` and `skill` to catch banned words,
  broken links and overlong READMEs.
- **Push checks:** Use `commits` and `local-paths` to block pushes with invalid commit messages or
  paths to your home folder.
- **Test checks:** Use `test-timeouts` to check timeouts by test lane and `test-layout` to check
  where tests live.
- **Names in restricted folders:** Use `name-leaks` to keep feature and service names out of folders
  where you've forbidden them.
- **CI checks:** Use `workflows` to lint workflows, `ci-plan` to plan CI checks and `ci-only` to
  guard lint and type checks that run across the whole repo.
- **Dependency checks:** Use `dependency-gates` to find stale dependency age exclusions, stale
  overrides and stale audit ignores.
- **PR descriptions:** Use `pr-body` to check a pull request description against the PR template.

## Documentation

Run `bun x chex` to list the checks. Follow the
[pre-push setup](../../docs/runbooks/downstream-repo-setup.md) or browse the
[docs](../../docs/README.md).
