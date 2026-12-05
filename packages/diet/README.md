<div align="center">
  <h1>@zgeoff/diet</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/diet"><img src="https://img.shields.io/npm/v/@zgeoff/diet" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a> •
    <a href="../../docs/architecture/memory-caps.md">Memory caps</a>
  </p>
</div>

**diet** runs a command under a memory cap, so a runaway type check dies before your host does.

It runs the command in a cgroup of its own with no swap, then prints how close the run came to its
budget. It exits with the command's status, or 1 when the kernel OOM-killed it.

## Install

```sh
bun add -d @zgeoff/diet
```

`diet` needs Linux with cgroup v2. Anywhere else it warns and runs the command uncapped.

## Usage

Cap a command at the host's memory:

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

- **A sensible default:** with no budget, the cap is the host's memory, or the tightest cgroup cap
  above it. On an elastic VM, it grows when the host does.
- **[Pick your cap](../../docs/architecture/memory-caps.md#the-modes):** a systemd scope, with or
  without sudo, or a cgroup `diet` writes itself.
- **An honest peak:** the run's anonymous memory, which the kernel can't take back. After an OOM
  kill, it reports the cgroup's `memory.peak` when that's higher.
- **CI-aware:** an OOM kill in GitHub Actions gets an error annotation.
- **Stoppable:** a signal to `diet` goes on to the command, and the report still prints.

## Documentation

[Memory caps](../../docs/architecture/memory-caps.md) covers why `diet` uses a cgroup, how each mode
caps, and what a run reports.
