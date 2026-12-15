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

**rig** runs every test lane in a Bun repo, including the browser lane, with limits you declare in
one place.

Rig picks the unit worker count. Unit runs skip other lanes' files. Other lanes run one file at a
time. Each lane has a timeout and a default per-test memory limit (`100M` for unit tests, `1G`
elsewhere).

## Install

```sh
bun add -d @zgeoff/rig
bunx rig init
```

Run `rig init` to write a starter config and add a script for each lane with files in your repo.

On supported hosts, [`@zgeoff/diet`](../diet/README.md) caps test and benchmark processes at launch.
Rig runs evaluations directly in Bun.

## Usage

Run the tests affected by changes on your branch:

```sh
rig related
```

Run one file with a seed so you can repeat the test order:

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
- **Local runs:** unless `CI` or `RIG_ALLOW_WIDE_RUN` is enabled, name the tracked test files to
  run with a lane command. Under the same conditions, rig adds `--bail` to stop after the first
  failure and avoid repeated timeouts from a hook that never resolves. Rig keeps any `--bail` you
  pass. To run tests in a file that match a pattern, use `rig unit <file> -t <name>`.
- **One timeout per lane:** rig refuses `--timeout`, `--isolate` and `--concurrent`, and runs every
  file in random order.
- **[A browser lane](../../docs/guides/browser-lane.md):** run Chrome through `Bun.WebView` and use
  `runInPage` to call a function in the page.
- **Programs, benchmarks and evals:** `rig e2e` and `rig bench` build the programs they run, and
  `rig eval` runs the evaluation suites.
- **Shared limits:** declare the limits once for rig and the `@zgeoff/oxlint-config` rules.

## Documentation

See how to [run programs in e2e tests](../../docs/guides/e2e-programs.md) and
[set up the browser lane](../../docs/guides/browser-lane.md).
