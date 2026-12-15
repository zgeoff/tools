<div align="center">
  <h1>@zgeoff/diet</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/diet"><img src="https://img.shields.io/npm/v/@zgeoff/diet" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a> 
  </p>
</div>

**diet** runs a command under a memory cap, so a runaway type check dies before your host does.

For a capped run, `diet` runs the command in a separate cgroup with swap disabled and reports peak
memory. After an out-of-memory kill in that cgroup, `diet` returns a failure status. Otherwise, it
returns the command's exit status.

## Install

```sh
bun add -d @zgeoff/diet
```

To cap memory, run `diet` on Linux with a supported cgroup v2 mode. Without that support, `diet`
warns and runs the command uncapped.

## Usage

Run a type check with the default cap.

```sh
diet -- bun run typecheck
```

Give it a budget:

```sh
diet --budget 4G -- bun test
```

```text
diet: peaked at 1.2 GB of 4 GB
```

## Features

- **A sensible default:** if you leave out the budget, `diet` uses the host's total memory, up to
  the lowest cap among ancestor cgroups. On an elastic VM, the cap can grow as the host adds memory.
- **Pick your cap:** a systemd scope, with or
  without sudo, or a cgroup `diet` writes itself.
- **An honest peak:** the run's anonymous memory, which the kernel can't take back. After an OOM
  kill, it reports the cgroup's `memory.peak` when that's higher.
- **CI-aware:** an OOM kill in GitHub Actions gets an error annotation.
- **Stoppable:** a signal to `diet` goes on to the command, and the report still prints.

## Documentation

Size tests, pre-push jobs and their fixtures with the [shared memory targets](../../docs/guides/memory-budgets.md).
