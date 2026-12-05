<div align="center">
  <h1>@zgeoff/commitlint-config</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/commitlint-config"><img src="https://img.shields.io/npm/v/@zgeoff/commitlint-config" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**commitlint-config** keeps my commit messages tidy: Conventional Commits, lower case, 72 characters
at most.

## Install

```sh
bun add -d @zgeoff/commitlint-config @commitlint/cli
```

```js
// commitlint.config.js
export default { extends: ['@zgeoff/commitlint-config'] };
```

## Usage

This header passes:

```text
feat(queue): park a job when its retries run out
```

These fail:

```text
Added a retry budget.
feature: park jobs
fix(queue): park a job when its retry budget runs out, and list the parked jobs on the dashboard
```

## Features

- **Known types:** `build`, `chore`, `ci`, `docs`, `feat`, `fix`, `perf`, `refactor`, `revert`,
  `style` and `test`.
- **Short headers:** lower case, 72 characters at most, and no full stop.
- **Room to breathe:** a blank line before the body and before the footer.
