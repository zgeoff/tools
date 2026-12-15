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

**testing** drives a real program from a Bun test, and cleans up after it.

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

Type into a CLI in a real pseudo-terminal:

```ts
import { spawnCLI } from '@zgeoff/testing/cli';

const cli = await spawnCLI(['bun', 'src/cli.ts', 'init']);

await cli.screen.waitForText('Project name?');
await cli.user.type('ledger');
```

Run and start programs:

```ts
import { claimFreePorts, readStreamUntil, run, start } from '@zgeoff/testing/process';

await run(command, { args: ['--version'] }); // { exitCode, stdout, stderr }

await using ledger = await start(command, { ready: { url: '/health' } }); // stops with the test

await readStreamUntil(ledger.stdout, 'listening'); // the text read so far

claimFreePorts(2).take(); // a port nothing else holds
```

Wait, and change the environment for one test:

```ts
import { registerTestCleanup, removeEnvOverrides, updateEnv, waitFor } from '@zgeoff/testing';

await waitFor(() => expect(readEntries()).toHaveLength(2), { label: 'two entries' });

updateEnv('LEDGER_REGION', 'north'); // the preload puts it back
removeEnvOverrides(); // put every override back now
registerTestCleanup(() => server.stop()); // runs after the test
```

Put stand-ins on `PATH`:

```ts
import { createStubBin, createStubSudo, linkCommands, readStubCalls } from '@zgeoff/testing/bin';

createStubBin(bin, 'gh', { answers: [{ args: ['auth', 'status'], exitCode: 0 }] });

await createStubSudo(bin, record); // answers `sudo -n true`, and records the rest

linkCommands(bin, ['git', 'bun']); // the real commands, for a PATH of one folder
readStubCalls(bin); // [{ name, argv, cwd, env, stdin }]
```

Fake the clock, the network and a server:

```ts
import { createFakeClock, runClockUntil } from '@zgeoff/testing/clock';
import { createTestNetwork } from '@zgeoff/testing/fetch';
import { startStubServer } from '@zgeoff/testing/server';

const clock = createFakeClock(); // a Clock that moves only when told

clock.advance(30_000);

await runClockUntil(clock, () => job.isParked, { maxMs: 60_000 });

createTestNetwork({ handlers }); // msw, and fails a test on an unmatched request
startStubServer(() => Response.json({ ok: true })); // { url, requests, stop }
```

Build files and git repos:

```ts
import {
  createTempDir,
  readRunFolderPrefix,
  readTemplate,
  writeTreeFiles,
} from '@zgeoff/testing/fs';
import {
  createGitCommit,
  createGitOrigin,
  createGitRepo,
  readGitEnv,
  readGitHead,
  runGit,
} from '@zgeoff/testing/git';

const directory = createTempDir('ledger'); // { path, remove }, removed after the test

await writeTreeFiles(directory.path, { 'src/a.ts': 'export {};', 'old.ts': null });
await readTemplate({
  name: 'bundle',
  root,
  inputs: ['src/**'],
  exclude: ['src/**/*.test.ts'], // only if the build never reads test files
  write: build,
});

readRunFolderPrefix('ledger'); // the prefix a sweep reads to find dead runs

const env = readGitEnv(home); // no global config, hooks or GIT_DIR

const repo = await createGitRepo(env, [{ message: 'init', files: { 'a.ts': '' } }]); // fixed IDs

await createGitCommit(repo.path, env, { 'b.ts': '' });
await createGitOrigin(env); // a bare repo to push to
await readGitHead(repo.path, env);
await runGit(repo.path, env, ['log', '--oneline']);
```

Stub a function:

```ts
import {
  createBlockingStubKit,
  makeAnswerQueue,
  makeRejectingStub,
  makeRepeatingAnswerQueue,
  makeResolvingStub,
} from '@zgeoff/testing/mocks';

makeResolvingStub(order); // a mock that resolves
makeRejectingStub(new Error('timeout')); // a mock that rejects
createBlockingStubKit(order); // { stub, firstCall, release }: waits until you release it
makeAnswerQueue(['a', 'b']); // answers in order, then throws
makeRepeatingAnswerQueue(['a', 'b']); // answers in order, then repeats the last
```

## Documentation

Read [testing programs](../../docs/guides/testing-package.md) and
[the testing kit](../../docs/architecture/testing-kit.md).
