# Programs in e2e tests

An e2e test runs the program it checks. [`@zgeoff/rig`](../../packages/rig/README.md) builds each
program that `rig.config.ts` declares and finds it again from the test.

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

A program name is lowercase letters, digits and dashes, starting with a letter. Before the e2e
lane's tests run, `rig e2e` runs each program's `build` once. A failed build fails the lane and
prints the program's name and the build's output. The tests' environment then holds
`RIG_PROGRAM_<NAME>`, the name in upper case with dashes as underscores, set to the absolute path of
the artifact. Once `rig e2e` selects tests, it exits `2` if any package that needs a program lacks
one.

## Run a program in a test

rig owns only which command runs. `resolveProgram(name)` from `@zgeoff/rig/e2e` resolves to
`{ command, cwd }`: the command that runs the program, and the repo root to run it from. Use
[`@zgeoff/testing`](../../packages/testing/README.md) to run the command with the test's arguments.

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

`cwd` is the repo root in each case. rig finds it by walking up from the test process's working
directory to the folder that holds `rig.config.ts`, so it throws when that directory sits outside
the repo. Add `@zgeoff/testing` to the package's dev dependencies, rather than a helper of its own
that runs the command to its exit or waits for it to be ready.
