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

**gunshi-schema** builds [gunshi](https://gunshi.dev) flags from the JSON Schema for a command's
input and reconstructs that input from gunshi's parsed arguments.

## Install

```sh
bun add @zgeoff/gunshi-schema gunshi
```

## Usage

Build the flags from the input's JSON Schema. You can generate the schema with `z.toJSONSchema`.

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

Pass `flags.args` to the command. In `run`, call `readFlagInput` and validate the input from an `ok`
result against your schema.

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

- **Typed flags:** Use kebab-case flags with descriptions from the schema. Integer fields use
  number flags. Only string enums supply flag choices. Boolean flags also take `--no-<flag>`.
- **Lists, JSON and unions:** Repeat the flag for a list of scalars. Pass JSON text for other
  non-scalar fields. The fields under `allOf`, `anyOf` and `oneOf` become flags too.
- **Positionals:** Choose which fields take positional arguments.
- **Files:** `fromFile` adds `--<flag>-file <path>` to a string or JSON-text flag.
- **Failures:** `buildGunshiFlags` throws when it can't map the schema and options to flags.
  `readFlagInput` returns a `usage` result with one `FlagIssue` per problem. For a flag problem,
  read the spelling the user typed, such as `-r`, from the issue's `flag`. For a positional problem,
  read the name, such as `shelf`, from `positional`. In the one-line `message`, positional names
  appear in angle brackets, as in `<shelf>`. Call `buildUsageMessage` to format your own issues the same
  way. Call `toFlagIssues` to map schema validation issues to flags or positionals.

When gunshi rejects a flag value, pass the context from `onErrorCommand` to `readFlagInput` to get a
`usage` result.
