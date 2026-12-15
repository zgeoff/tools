<div align="center">
  <h1>@zgeoff/storyboard</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/storyboard"><img src="https://img.shields.io/npm/v/@zgeoff/storyboard" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a> 
  </p>
</div>

**storyboard** builds the animated SVG at the top of a README from one JSX scene, and checks it.

The files animate with SMIL, so they play on GitHub with no script, in dark and light.

## Install

In a Git repo with a `package.json`, use Bun 1.3 or later.

```sh
bun add -d @zgeoff/storyboard @zgeoff/rig
```

## Usage

Create your first scene.

```sh
bunx storyboard new hero
```

Build the scene in `scripts/storyboard/hero/scene.tsx`.

```sh
bun run storyboard
```

To run the checks, follow the steps that `storyboard new` prints. Only the browser suite needs
`@zgeoff/rig`.

## Features

- **A timeline with rules:** each change lands on a
  half-second grid, and a broken timing rule fails the build with the change's name.
- **Parts:** terminals, lines, typed prompts, statuses, alerts, flights, pulses, cursors and stamps,
  plus `defineHost` and `defineEffect` for your own.
- **No React:** `@zgeoff/storyboard/jsx-runtime` builds a plain tree.
- **Byte-stable:** a second build writes the same bytes, and a failing scene writes nothing.
- **Unit checks:** `@zgeoff/storyboard/checks` fails a stale file, an oversized one, or one off the
  allow-list.
- **Browser checks:** `@zgeoff/storyboard/browser` steps each file through its frames in Chrome, and
  fails on overlapping text, text outside the view, and a loop that doesn't close.

## Documentation

See the [tools documentation](../../docs/README.md).
