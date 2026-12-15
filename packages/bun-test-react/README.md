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
bun add -d @zgeoff/bun-test-react @zgeoff/bun-test-extended @testing-library/react react react-dom @types/bun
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
import { expect, test } from 'bun:test';
import { render, screen } from '@testing-library/react';

test('it lists a parked job in the queue', () => {
  render(<Queue jobs={[parkedJob]} />);

  expect(screen.getByRole('row', { name: /parked/u })).toBeInTheDocument();
});
```

## Features

- **[happy-dom](https://github.com/capricorn86/happy-dom) that keeps Bun's fetch:** the preload puts
  Bun's `fetch` and streams back after happy-dom replaces them.
- **[jest-dom](https://github.com/testing-library/jest-dom) matchers:** `toBeInTheDocument`,
  `toHaveTextContent` and the rest, loaded after the DOM exists so `screen` finds it.
- **Short failures:** when Bun inspects an element for a failure message, it prints the opening tag.
- **Clean slate:** after each test, the preload unmounts Testing Library trees before resetting
  tracked zustand stores, so the reset cannot trigger effects in those trees.
- **Resource loading:** happy-dom skips external stylesheets and iframe pages by default.
