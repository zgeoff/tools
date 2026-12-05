<div align="center">
  <h1>@zgeoff/format-codemod</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/format-codemod"><img src="https://img.shields.io/npm/v/@zgeoff/format-codemod" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/architecture/format-codemod-rules.md">Spacing rules</a>
  </p>
</div>

**format-codemod** puts a blank line between TypeScript statements where one belongs, and takes it
out where it doesn't.

## Install

```sh
bun add -d @zgeoff/format-codemod
```

## Usage

Fix a folder in place:

```sh
format-codemod 'src/**/*.{ts,tsx}'
```

Fail CI on a file it would change:

```sh
format-codemod --check 'src/**/*.{ts,tsx}'
```

Preview the diff:

```sh
format-codemod --dry src/queue.ts
```

Call it from code:

```ts
import { transform } from '@zgeoff/format-codemod';

const result = transform(source, { filename: 'component.tsx' }); // { output, edits, parseError }
```

## Features

- **[Opinionated spacing](../../docs/architecture/format-codemod-rules.md):** a superset of ESLint's
  `padding-line-between-statements` and `lines-between-class-members`.
- **Fast:** one parse per file with [oxc-parser](https://oxc.rs), and no type analysis, so it fits a
  pre-commit hook.
- **Safe:** an unknown flag is an error, so a mistyped `--check` never rewrites your files.
- **Idempotent:** a second run changes nothing.

## Documentation

Read the [spacing rules](../../docs/architecture/format-codemod-rules.md) and
[how it finds files](../../docs/architecture/format-codemod-inputs.md).
