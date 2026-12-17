<div align="center">
  <h1>@zgeoff/rig</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/rig"><img src="https://img.shields.io/npm/v/@zgeoff/rig" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a> •
    <a href="../../docs/guides/browser-lane.md">Browser lane</a>
  </p>
</div>

**rig** runs every test lane of a Bun repo from one declaration of its limits, browser lane
included.

Each lane (unit tests, e2e, a browser, a container) has its own timeout, workers, memory cap for the
whole run, and test memory limit for each test (`100M` by default for unit tests and `1G` for the
other lanes). A test that grows its process past the test memory limit gets a warning, and one that
grows past twice that limit fails. The unit run excludes the other lanes.

## Install

```sh
bun add -d @zgeoff/rig
bunx rig init
```

`rig init` adds a script for each lane the repo has files for, and writes a starter config. Rig runs
lane tests under [`@zgeoff/diet`](../diet/README.md), which fails only the run that exceeds its
memory cap.

## Usage

Run the tests your branch reaches:

```sh
rig related
```

Run one file, and replay its order:

```sh
rig unit src/queue.test.ts --seed=1
```

Run one tracked e2e test file:

```sh
rig e2e e2e/checkout.test.ts
```

Declare a lane of your own in `rig.config.ts`:

```ts
import { defineRig } from '@zgeoff/rig';

export default defineRig({
  ignore: ['docs/drafts/**'],
  lanes: { kiln: { suffix: '.kiln', limit: '15s', start: './test-utils/start-kiln.ts' } },
});
```

Test in a real page:

```ts
import { runInPage } from '@zgeoff/rig';
import { z } from 'zod';

const title = await runInPage(view, () => document.title, undefined, z.string());
```

Save this as `bench/parse-url.bench.ts` or `src/parse-url.bench.ts` in a package. Track it in Git.

```ts
import { defineBench } from '@zgeoff/rig/bench';

export default defineBench({
  name: 'check a receipt URL',
  budget: '1ms',
  run: () => {
    URL.canParse('/receipts/42', 'https://shop.example');
  },
});
```

Run `rig bench parse-url`. Compare with `rig bench --base main parse-url`. Only the working tree
must meet its median budget at each concurrency level.

Track `evals/receipts/run-receipts-eval.ts` and run `rig eval receipts`. Rig runs the script from
the repo root.

## Features

- **Lanes:** `e2e`, `browser`, `docker`, `host`, `agent-sdk`, `model-api`, and any lane you declare.
- **Polite on a laptop:** unless `CI` or `RIG_ALLOW_WIDE_RUN` is enabled, name the tracked test
  files to run with a lane command. Name the tests of a file that match a pattern with
  `rig unit <file> -t <name>`. Under the same conditions, rig adds `--bail` to stop after the first
  failure and avoid repeated timeouts from a hook that never resolves.
- **One timeout per lane:** rig refuses `--timeout`, `--isolate` and `--concurrent`, and runs every
  file in random order.
- **[A browser lane](../../docs/guides/browser-lane.md):** Chrome through `Bun.WebView`, with
  `runInPage` to call a real function in the page.
- **Programs, benchmarks and evals:** `rig e2e` and `rig bench` build the programs they run, and
  `rig eval` runs the evaluation suites.
- **One source for the limits:** the `@zgeoff/oxlint-config` rules read the same declaration.

## Documentation

See how to [run programs in e2e tests](../../docs/guides/e2e-programs.md) and
[set up the browser lane](../../docs/guides/browser-lane.md).
