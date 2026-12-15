<div align="center">
  <h1>@zgeoff/format-codemod</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/format-codemod"><img src="https://img.shields.io/npm/v/@zgeoff/format-codemod" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>
</div>

**format-codemod** adds and removes blank lines between TypeScript statements to match its spacing
rules.

## Install

```sh
bun add -d @zgeoff/format-codemod
```

## Usage

Apply the spacing rules to the matching files in place.

```sh
format-codemod 'src/**/*.{ts,tsx}'
```

Fail CI if `format-codemod` would change a file.

```sh
format-codemod --check 'src/**/*.{ts,tsx}'
```

Preview the diff.

```sh
format-codemod --dry src/queue.ts
```

Call `transform` from code.

```ts
import { transform } from '@zgeoff/format-codemod';

const result = transform(source, { filename: 'component.tsx' }); // { output, edits, parseError }
```

## Features

- **Spacing rules:** format-codemod covers the cases in ESLint's `padding-line-between-statements`
  and `lines-between-class-members` rules, plus other cases.
- **Fast parsing:** format-codemod uses [oxc-parser](https://oxc.rs) without type analysis.
- **Flag validation:** format-codemod rejects unknown flags, so a mistyped `--check` never rewrites your files.
- **Idempotent:** a second run changes nothing.

## Documentation

Run `format-codemod --help` for file inputs and ignore patterns.
