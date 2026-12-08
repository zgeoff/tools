<div align="center">
  <h1>@zgeoff/gunshi-schema</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/gunshi-schema"><img src="https://img.shields.io/npm/v/@zgeoff/gunshi-schema" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**gunshi-schema** turns the JSON Schema of a command's input into [gunshi](https://gunshi.dev)
flags, and turns what gunshi parsed back into that input.

## Install

```sh
bun add @zgeoff/gunshi-schema gunshi
```

## Usage

Build the flags from the input's JSON Schema, such as the one `z.toJSONSchema` gives:

```ts
import { buildGunshiFlags } from '@zgeoff/gunshi-schema';

const flags = buildGunshiFlags(
  {
    type: 'object',
    properties: {
      shelf: { type: 'string' },
      reason: { type: 'string' },
      tags: { type: 'array', items: { type: 'string' } },
    },
    required: ['shelf', 'reason'],
  },
  // FlagOptions: the positionals in order, and a FlagOverride per flag
  { positionals: ['shelf'], flags: { reason: { short: 'r', fromFile: true } } },
);
// GunshiFlags: `args` holds reason (short `r`), reason-file, tags and the shelf positional, and
// `fields` one FieldFlag per field, such as { field: 'reason', flag: 'reason', type: 'string', … }.
```

Give `flags.args` to a gunshi command, and read the input in its `run`:

```ts
import { readFlagInput } from '@zgeoff/gunshi-schema';
import { define } from 'gunshi';

const command = define({
  name: 'close',
  args: flags.args,
  run: async (ctx) => {
    // readFlagInput reads the ParsedFlags of ctx: its tokens, values, explicit, rest and validationError
    const result = await readFlagInput(flags, ctx, {
      readTextFile: async (path) => await Bun.file(path).text(),
    });
    // For `close aisle-4 -r "Sold out" --tags fruit --tags ripe`, the FlagInput is
    // { kind: 'ok', input: { shelf: 'aisle-4', reason: 'Sold out', tags: ['fruit', 'ripe'] } }
    // and for `close aisle-4 -r "Sold out" --reason-file reason.txt`, it is
    // { kind: 'usage', message: '-r: Give it or --reason-file, not both.',
    //   issues: [{ flag: '-r', message: 'Give it or --reason-file, not both.' }] }
  },
});
```

## Features

- **Typed flags:** a string, number, integer or boolean field becomes a flag of that type, in kebab
  case, with its description and enum choices. A boolean flag also takes `--no-<flag>`.
- **Lists, JSON and unions:** a list of scalars repeats its flag, and any other field takes JSON
  text. The fields under `allOf`, `anyOf` and `oneOf` become flags too.
- **Positionals:** a field you name takes a word in place of a flag.
- **Files:** `fromFile` adds `--<flag>-file <path>` to a string or JSON-text flag.
- **Failures:** `buildGunshiFlags` throws when it can't map the schema and options to flags.
  `readFlagInput` returns a `usage` result with one `FlagIssue` per problem. When the problem has a
  flag, the issue's `flag` holds it as typed, such as `-r`, and when it has a positional, its
  `positional` holds the name, such as `shelf`. In the one-line `message`, a positional reads
  `<shelf>`. Call `buildUsageMessage` to build the same line for issues of your own, and
  `toFlagIssues` to give each issue of a schema validation, such as zod's, the flag of its field.

`readFlagInput` returns a value that gunshi itself refused, such as text given to a number flag, as
a `usage` result. The package checks no value against the schema, so validate the input where the
command runs.
