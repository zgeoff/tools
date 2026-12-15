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

**diet** caps a command's memory use so a type check stops before it exhausts the host's memory.

When you cap a command, `diet` runs it in a separate cgroup with swap disabled and reports peak
memory use. You get the command's exit status unless an out-of-memory kill occurs in that cgroup.
In that case, `diet` returns a failure status.

## Install

```sh
bun add -d @zgeoff/diet
```

Run `diet` on Linux with a supported cgroup v2 mode to cap memory. Without that support, `diet`
warns you and runs the command without a cap.

## Usage

Run a type check with the default cap.

```sh
diet -- bun run typecheck
```

Set a memory budget for your tests.

```sh
diet --budget 4G -- bun test
```

```text
diet: peaked at 1.2 GB of 4 GB
```

## Features

- **Default cap:** if you leave out the budget, `diet` uses the host's total memory, up to
  the lowest cap among ancestor cgroups. On an elastic VM, the cap can grow as the host adds memory.
- **Cgroup modes:** use a systemd scope with or without sudo, or let `diet` write the cgroup itself.
- **Peak memory:** `diet` reports peak anonymous memory, which the kernel can't reclaim. After an
  OOM kill, `diet` reports the cgroup's `memory.peak` if that value is higher.
- **GitHub Actions:** `diet` adds an error annotation after an OOM kill.
- **Signals:** when you send `diet` a signal, it forwards the signal to the command and still
  prints the report.

## Documentation

Size tests, pre-push jobs and their fixtures with the
[shared memory targets](../../docs/guides/memory-budgets.md).
