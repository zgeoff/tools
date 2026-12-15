# Programs in e2e tests

An e2e test runs the program it checks. [`@zgeoff/rig`](../../packages/rig/README.md) builds each
program you declare in `rig.config.ts`. Resolve the program by name in the test.

## Declare a program

Declare a program for each package whose `e2e/` folder has tracked tests that belong to the e2e
lane.

```ts
import { defineRig } from '@zgeoff/rig';

export default defineRig({
  programs: {
    'kettle-cli': {
      package: 'packages/kettle',
      source: 'src/cli.ts',
      build: 'bun build src/cli.ts --outfile dist/cli.js',
      artifact: 'dist/cli.js',
    },
  },
});
```

- `package` is the package folder, relative to the repo root.
- `source` is the entry file, relative to the package.
- `build` is a shell command that rig runs from the package folder.
- `artifact` is the built file, relative to the package.

Start each program name with a lowercase letter. Use only lowercase letters, digits and dashes.
Before the e2e lane's tests run, `rig e2e` runs each program's `build` once. If a build fails,
`rig e2e` fails the lane and prints the program's name and the build's output. For each program,
`rig e2e` sets `RIG_PROGRAM_<NAME>` in the test environment to the artifact's absolute path. In
`<NAME>`, the letters are uppercase and underscores replace dashes. Once `rig e2e` selects tests,
it exits `2` if any package that needs a program lacks one.

## Run a program in a test

Call `resolveProgram(name)` from `@zgeoff/rig/e2e` to get the command and its working directory
(`cwd`). Pass both to [`@zgeoff/testing`](../../packages/testing/README.md) with the test's arguments.

```ts
import { expect, test } from 'bun:test';
import { resolveProgram } from '@zgeoff/rig/e2e';
import { run, start } from '@zgeoff/testing/process';

test('it boils two cups and serves a health check', async () => {
  const kettle = await resolveProgram('kettle-cli');

  const result = await run(kettle.command, { args: ['boil', '--cups=2'], cwd: kettle.cwd });
  expect(result.exitCode).toBe(0);

  await start(kettle.command, {
    args: ['serve'],
    cwd: kettle.cwd,
    ready: { url: '/health' },
  });
});
```

- When `RIG_PROGRAM_<NAME>` is non-empty, the command runs `.js` and `.ts` artifacts with Bun and
  other artifacts as executables.
- When the artifact variable is missing or empty and `CI` is non-empty, `resolveProgram` throws. Run
  `rig e2e` in CI to test the built artifact.
- When both variables are missing or empty, the command runs the declared source file with Bun. You
  can run the test locally with `bun test` without a build.

`resolveProgram` looks for `rig.config.ts` in the test process's working directory and then in
its parent folders. It returns the first matching folder as the repo root (`cwd`). If it finds
no `rig.config.ts`, `resolveProgram` throws.

Add `@zgeoff/testing` to the package's dev dependencies. Use its process helpers to wait for the
command to exit or become ready.
