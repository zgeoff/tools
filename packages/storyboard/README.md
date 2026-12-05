<div align="center">
  <h1>@zgeoff/storyboard</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/storyboard"><img src="https://img.shields.io/npm/v/@zgeoff/storyboard" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a> •
    <a href="../../docs/architecture/storyboard.md">How it works</a>
  </p>
</div>

**storyboard** builds the animated SVG at the top of a README from one JSX scene, and checks it.

The files animate with SMIL, so they play on GitHub with no script, in dark and light.

## Install

```sh
bun add -d @zgeoff/storyboard @zgeoff/rig
bunx storyboard new hero
```

`storyboard new` writes a scene that builds as it stands, plus the two check suites and a
`storyboard` script. Only the browser suite needs `@zgeoff/rig`.

## Usage

Write the scene as stages:

```tsx
const intro = (
  <Stage caption="You give the agent a task.">
    <Type id="prompt" on={agent} typing={{ steps: 2 }} sends={{ steps: 3 }}>
      write a short summary
    </Type>
    <Status on={agent} at="prompt.sent" tone="amber">
      thinking
    </Status>
  </Stage>
);
```

Build it:

```sh
bun run storyboard
```

## Features

- **[A timeline with rules](../../docs/architecture/storyboard.md):** each change lands on a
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

[How storyboard works](../../docs/architecture/storyboard.md) gives the timing rules and the checks.
