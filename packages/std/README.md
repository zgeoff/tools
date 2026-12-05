<div align="center">
  <h1>@zgeoff/std</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/std"><img src="https://img.shields.io/npm/v/@zgeoff/std" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a> •
    <a href="../../docs/architecture/std-typed-helpers.md">Typed helpers</a>
  </p>
</div>

**std** is the small TypeScript helpers my repos kept writing twice, with no dependencies.

## Install

```sh
bun add @zgeoff/std
```

## Usage

Drop the `undefined` keys, so an object fits `exactOptionalPropertyTypes`:

```ts
import { toExactOptional } from '@zgeoff/std';

const options: { label?: string; retries: number } = toExactOptional({ label, retries: 3 });
```

Index parsed JSON:

```ts
import { isRecord } from '@zgeoff/std';

const name = isRecord(parsed) ? parsed['name'] : undefined;
```

Turn outside input into a literal union, with no cast:

```ts
import { isOneOf } from '@zgeoff/std';

const size = isOneOf(input, ['small', 'large'] as const) ? input : 'small';
```

Read a file that may not exist:

```ts
import { readOptionalText } from '@zgeoff/std';

const lefthook = await readOptionalText('lefthook.yml');
```

## Features

- **[Typed helpers](../../docs/architecture/std-typed-helpers.md):** `toExactOptional`, `toRows`,
  `pick`, `mergeDeep` and more, each holding the one type assertion its job needs, so your code
  needs none.
- **Honest narrowing:** `isRecord` rejects arrays and `null`, and `isOneOf` matches `NaN`.
- **Quiet misses:** `readOptionalText` returns `undefined` for a missing file or folder, throws on
  anything else, and reads a procfs file in full.
- **Testable output:** pass `writeStdout` as a command's writer at its entry point, so a test hands
  in its own.
- **[A file lock](../../docs/architecture/std-file-lock.md):** `withFileLock`, from
  `@zgeoff/std/with-file-lock`, because it needs Bun.
- **[No sleep loops](../../docs/architecture/std-wait-until.md):** `waitUntil` reads a value again
  on each change or tick until it's done.
