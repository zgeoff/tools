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

**bun-test-react** sets up `bun test` for React with a DOM, jest-dom matchers, and cleanup after
every test.

## Install

```sh
bun add -d @zgeoff/bun-test-react @zgeoff/bun-test-extended @testing-library/react react react-dom @types/bun
```

Keep the preload order below so the zustand preload runs before any store exists. If you don't use
zustand, omit `@zgeoff/bun-test-react/zustand`.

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

- **[happy-dom](https://github.com/capricorn86/happy-dom) with Bun's fetch:** the preload restores
  Bun's `fetch` and streams after happy-dom replaces them.
- **[jest-dom](https://github.com/testing-library/jest-dom) matchers:** the preload loads matchers
  such as `toBeInTheDocument` and `toHaveTextContent` after the DOM exists so `screen` can find the
  DOM.
- **Short failure messages:** when Bun inspects an element for a failure message, it prints the
  opening tag.
- **Cleanup after each test:** the preload unmounts Testing Library trees before resetting tracked
  zustand stores so the reset cannot trigger effects in those trees.
- **Resource loading:** happy-dom skips external stylesheets and iframe pages by default.
