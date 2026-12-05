<div align="center">
  <h1>@zgeoff/testing</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/testing"><img src="https://img.shields.io/npm/v/@zgeoff/testing" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a> •
    <a href="../../docs/guides/testing-package.md">Testing programs</a>
  </p>
</div>

**testing** drives a real program from a Bun test: type into it in a terminal, or start it and wait
until it's ready.

## Install

```sh
bun add -d @zgeoff/testing
```

```toml
# bunfig.toml
[test]
preload = ["@zgeoff/testing/preload"]
```

## Usage

Type into a CLI the way a person would:

```ts
import { spawnCLI } from '@zgeoff/testing/cli';

const cli = await spawnCLI(['bun', 'src/cli.ts', 'init']);

await cli.screen.waitForText('Project name?');
await cli.user.type('ledger');
await cli.user.pressEnter();

expect(await cli.result).toBe(0);
```

Start a server and call it:

```ts
import { start } from '@zgeoff/testing/process';

await using ledger = await start(command, { ready: { url: '/health' } });

await fetch(`${ledger.url}/entries`);
```

Wait for a condition, with no sleep:

```ts
import { updateEnv, waitFor } from '@zgeoff/testing';

updateEnv('LEDGER_REGION', 'north');

await waitFor(() => expect(readEntries()).toHaveLength(2), { label: 'two entries' });
```

## Features

- **A real terminal:** `spawnCLI` gives you `screen` queries, `user` keystrokes, `resize` and OSC 8
  links.
- **Processes that clean up:** `run` runs to exit with stdin and a time limit, and `start` picks a
  free port and stops the whole process group. Every handle dies with its test.
- **No leaks:** the preload restores every `updateEnv` override after its test.
- **Shared kit:** `./bin`, `./clock`, `./fetch`, `./fs`, `./git`, `./mocks`, `./process` and
  `./server` hold the helpers several repos' tests share.
- **Bring your own command:** the package takes a `readonly string[]`. With
  [`@zgeoff/rig`](../rig/README.md), `resolveProgram` from `@zgeoff/rig/e2e` supplies it.

A signal kill exits with 128 plus the signal number.

## Documentation

Read [testing programs](../../docs/guides/testing-package.md).
