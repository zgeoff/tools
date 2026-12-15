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

**storyboard** builds and checks two animated README SVGs from one JSX scene, one for dark mode and
one for light mode.

You can see both SVGs animate on GitHub without scripts because they use SMIL.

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

Build `scripts/storyboard/hero/scene.tsx`.

```sh
bun run storyboard
```

To run the checks, follow the steps that `storyboard new` prints. Only the browser suite needs
`@zgeoff/rig`.

## Features

- **Timing:** put each change on a half-second grid. If a change breaks a timing rule, look for its
  name in the build error.
- **Scene components:** use terminals, lines, typed prompts, statuses, alerts, flights, pulses,
  cursors and stamps, or define your own with `defineHost` and `defineEffect`.
- **No React:** `@zgeoff/storyboard/jsx-runtime` builds a plain tree.
- **Repeatable builds:** rebuild the same scene to get the same bytes. If the scene fails, the build
  writes nothing.
- **Unit checks:** `@zgeoff/storyboard/checks` rejects stale or oversized SVGs and SVGs with
  disallowed elements or attributes.
- **Browser checks:** `@zgeoff/storyboard/browser` steps through each SVG in Chrome and fails
  on overlapping text, text outside the view, or a loop that doesn't close.

## Documentation

See the [tools documentation](../../docs/README.md).
