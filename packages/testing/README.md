<div align="center">
  <h1>@zgeoff/testing</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/testing"><img src="https://img.shields.io/npm/v/@zgeoff/testing" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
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

Pass a command array and set `cwd` to its working directory. The helpers append `args` to the
command. With rig, get `{ command, cwd }` from `resolveProgram` in `@zgeoff/rig/e2e`.

Use `spawnCLI` for prompts or screen redraws.

```ts
import { spawnCLI } from '@zgeoff/testing/cli';

const cli = await spawnCLI(['bun', 'src/cli.ts', 'init']);

await cli.screen.waitForText('Project name?');
await cli.user.type('ledger');
```

Use `run` for a program that exits on its own. On timeout, `run` kills the process group and throws
with its output. Pass `input` to send text to stdin before it closes.

Use `start` for a server or worker. Read `PORT` in the program or pass the port through an `args` or
`env` callback. Set `ready` to wait for an HTTP 2xx response, a matching stdout line or an async
check that returns `true`. If the program exits before readiness or the wait times out, `start`
stops the process group and throws with its output.

```ts
import { claimFreePorts, readStreamUntil, run, start } from '@zgeoff/testing/process';

await run(command, { args: ['--version'], timeoutMs: 5000 });

await using ledger = await start(command, { ready: { url: '/health' } }); // stops with the test

await ledger.waitForLine('listening'); // reads after the last stdout match

await readStreamUntil(stream, 'listening');

claimFreePorts(2).take(); // the first of two free ports
```

Retry an assertion with `waitFor` and change the test environment with `updateEnv`. A `waitFor`
timeout includes the label and last error.

```ts
import { registerTestCleanup, removeEnvOverrides, updateEnv, waitFor } from '@zgeoff/testing';

await waitFor(() => expect(readEntries()).toHaveLength(2), { label: 'two entries' });

updateEnv('LEDGER_REGION', 'north'); // the preload puts it back
removeEnvOverrides(); // put every override back now
registerTestCleanup(() => server.stop()); // runs after the test
```

Put stand-ins on `PATH`:

```ts
import {
  createStubBin,
  createStubSudo,
  linkCommands,
  readStubCalls,
  runBashScript,
} from '@zgeoff/testing/bin';

createStubBin(bin, 'gh', { answers: [{ args: ['auth', 'status'], exitCode: 0 }] });

await createStubSudo(bin, record); // answers `sudo -n true`, and records the rest

linkCommands(bin, ['git', 'bun']); // the real commands, for a PATH of one folder
readStubCalls(bin);

// bash with a PATH of one folder; ssh, scp, sftp, rsync and tailscale get stand-ins that exit 97
await runBashScript({
  script,
  args: [],
  stubDirectory: bin,
  tempDirectory,
  commands: ['cat'],
  env: {},
});
```

Fake the clock and start a stub server.

```ts
import { createFakeClock, runClockUntil } from '@zgeoff/testing/clock';
import { startStubServer } from '@zgeoff/testing/server';

const clock = createFakeClock(); // a Clock that moves only when told

clock.advance(30_000);

await runClockUntil(clock, () => job.isParked, { maxMs: 60_000 });

startStubServer(() => Response.json({ ok: true }));
```

Mock `fetch` once per process in a test preload. Add the preload file's path to `preload` under
`[test]` in `bunfig.toml`.

```ts
import { createTestNetwork } from '@zgeoff/testing/fetch';

createTestNetwork({ handlers }); // fails the test if no handler matches an intercepted request

import { createFakeGitHub } from '@zgeoff/testing/github';

const github = createFakeGitHub(); // a GitHub with state; its github.handlers go in the network
github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln' } });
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

makeResolvingStub(order);
makeRejectingStub(new Error('timeout'));
createBlockingStubKit(order); // { stub, firstCall, release }: waits until you release it
makeAnswerQueue(['a', 'b']); // answers in order, then throws
makeRepeatingAnswerQueue(['a', 'b']); // answers in order, then repeats the last
```

## Documentation

Read [how to declare and resolve programs for end-to-end tests](../../docs/guides/e2e-programs.md).

Read [how to test a client against the fake of GitHub](../../docs/guides/github-fake.md).
