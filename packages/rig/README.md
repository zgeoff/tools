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

Unit tests, e2e, a browser, a container: each lane gets its own timeout, workers, memory cap and
test memory limit (100M for unit tests, 1G for every other lane), and the unit run never pulls a lane
in by mistake.

## Install

```sh
bun add -d @zgeoff/rig
bunx rig init
```

`rig init` adds a script for each lane the repo has files for, and writes a starter config. rig runs
each command under [`@zgeoff/diet`](../diet/README.md), so a run that outgrows its memory fails
alone.

## Usage

Run the tests your branch reaches:

```sh
rig related
```

Run one file, and replay its order:

```sh
rig unit src/queue.test.ts --seed=1
```

Run a lane:

```sh
rig e2e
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

## Features

- **Lanes:** `e2e`, `browser`, `docker`, `host`, `agent-sdk`, `model-api`, and any lane you
  declare.
- **Local unit runs:** outside CI, name a test file when you run `rig unit`. Use
  `rig unit <file> -t <name>` to select tests by name. Rig adds `--bail` by default so a hook that
  never resolves fails after one timeout. Pass your own `--bail` to override the default. To allow a
  wide run and drop the default `--bail`, set `RIG_ALLOW_WIDE_RUN=1`.
- **One timeout per lane:** rig refuses `--timeout`, `--isolate` and `--concurrent`, and runs
  every file in random order.
- **[A browser lane](../../docs/guides/browser-lane.md):** Chrome through `Bun.WebView`, with
  `runInPage` to call a real function in the page.
- **Programs, benchmarks and evals:** `rig e2e` and `rig bench` build the programs they run, and
  `rig eval` runs the evaluation suites.
- **One source for the limits:** the `@zgeoff/oxlint-config` rules read the same declaration.
