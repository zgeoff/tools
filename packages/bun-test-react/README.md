<div align="center">
  <h1>@zgeoff/bun-test-react</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/bun-test-react"><img src="https://img.shields.io/npm/v/@zgeoff/bun-test-react" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**bun-test-react** sets up `bun test` for React: a DOM, the jest-dom matchers, and a clean slate
after every test.

## Install

```sh
bun add -d @zgeoff/bun-test-react @testing-library/react react react-dom
```

The zustand preload has to load before any store exists, so keep this order. Leave it out in a repo
without zustand:

```toml
# bunfig.toml
[test]
preload = ["@zgeoff/bun-test-extended", "@zgeoff/bun-test-react/zustand", "@zgeoff/bun-test-react"]
```

```jsonc
// tsconfig.json
{ "compilerOptions": { "types": ["bun", "@zgeoff/bun-test-extended", "@zgeoff/bun-test-react"] } }
```

## Usage

```tsx
import { render, screen } from '@testing-library/react';

test('the queue lists a parked job', () => {
  render(<Queue jobs={[parkedJob]} />);

  expect(screen.getByRole('row', { name: /parked/u })).toBeInTheDocument();
});
```

## Features

- **[happy-dom](https://github.com/capricorn86/happy-dom) that keeps Bun's fetch:** the preload puts
  Bun's `fetch` and streams back after happy-dom replaces them.
- **[jest-dom](https://github.com/testing-library/jest-dom) matchers:** `toBeInTheDocument`,
  `toHaveTextContent` and the rest, loaded after the DOM exists so `screen` finds it.
- **Short failures:** a failing matcher prints a node as its opening tag, not happy-dom's whole
  object graph.
- **Clean slate:** after each test, every tree unmounts and then every zustand store resets, so no
  effect writes the old test's state back.
- **Offline:** a test document fetches no external stylesheet and loads no iframe.
