<div align="center">
  <h1>@zgeoff/orpc-cli</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/orpc-cli"><img src="https://img.shields.io/npm/v/@zgeoff/orpc-cli" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**orpc-cli** builds a [gunshi](https://gunshi.dev) CLI from an [oRPC](https://orpc.dev) 2.0
contract, with one command per procedure, JSON on stdout and one exit code per kind of result.

## Install

Use Bun 1.3 or later.

```sh
bun add @zgeoff/orpc-cli @orpc/client@2.0.0-beta.55 @orpc/contract@2.0.0-beta.55 \
  @orpc/mcp@2.0.0-beta.55 gunshi@1.0.0-rc.13
```

## Usage

Configure the CLI in one file, which the entry point, the snapshot script and its test all read:

```ts
// apps/cli/src/cli-config.ts
import { contract } from '@library/contract';
import type { CLIConfig, ExtraCommand } from '@zgeoff/orpc-cli';

// A hand-written command, for work no procedure backs or in place of a hidden one. Its run gets an
// ExtraCommandContext, with the parsed `values` and `positionals`, the `client` and `readTextFile`,
// and returns a CommandResult.
const login: ExtraCommand<typeof contract> = {
  description: 'Saves a library card.',
  args: { card: { type: 'positional' } },
  run: (context) =>
    Promise.resolve({ kind: 'ok', output: { card: context.values['card'] }, human: 'Saved.' }),
};

export const cliConfig = {
  name: 'library',
  contract,
  // A CommandOverride per procedure path. A path or a field the contract lacks is a type error.
  // `command` gives a command its words, and `hidden` drops the command.
  overrides: {
    'book.lendOut': {
      positionals: ['book'],
      flags: { note: { short: 'n', fromFile: true } },
      human: (output) => `Lent ${output.book} for ${output.days} days.`,
    },
    'member.join': { command: ['members', 'add'] },
    'book.remove': { hidden: true },
  },
  // Keyed by command words. `book audit` would sit beside the generated `book` commands, and
  // `book remove` would take the hidden procedure's words.
  extra: { login },
} satisfies CLIConfig<typeof contract>;
```

Run a command line in the entry point, which owns `process`:

```ts
import type { contract } from '@library/contract';
// main.ts
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import type { ContractRouterClient } from '@orpc/contract';
import { runContractCLI } from '@zgeoff/orpc-cli';
import type { CLIIO, ContractCLIOptions, ExitCode } from '@zgeoff/orpc-cli';
import { cliConfig } from './cli-config.ts';

// CLIIO holds every outside effect, so a test passes fakes.
const io: CLIIO = {
  writeStdout: (text) => {
    process.stdout.write(text);
  },
  writeStderr: (text) => {
    process.stderr.write(text);
  },
  readTextFile: (path) => Bun.file(path).text(),
};

const options: ContractCLIOptions<typeof contract> = {
  ...cliConfig,
  version: '1.4.0',
  argv: process.argv.slice(2),
  client: createORPCClient<ContractRouterClient<typeof contract>>(
    new RPCLink({ origin: 'https://library.example', url: '/rpc' }),
  ),
  io,
};

const exitCode: ExitCode = await runContractCLI(options);

process.exitCode = exitCode;
```

```console
$ library book lend-out b-7 --member m-2 -n "For the reading group."
{"book":"b-7","member":"m-2","days":14}
$ echo $?
0
$ library book lend-out b-7 --member m-2 --human
Lent b-7 for 14 days.
$ library book lend-out b-on-loan --member m-2
{"error":{"kind":"refused","code":"ON_LOAN","message":"The book is on loan.","data":{"due":"2026-03-14"}}}
$ echo $?
1
$ library book lend-out --input '{"book":7,"member":"m-2"}'
{"error":{"kind":"usage","message":"Input validation failed","issues":[{"flag":"--input","path":["book"],"message":"Invalid input: expected string, received number"}]}}
$ echo $?
2
$ library book lend-out b-7 --member m-2 --days soon
{"error":{"kind":"usage","message":"--days: Give it a number, not `soon`.","issues":[{"flag":"--days","message":"Give it a number, not `soon`."}]}}
```

Each `FlagIssue` has a `message` and can include a `flag`, a `positional` or a `path` to the
problem. A flag the CLI refuses keeps the dashes you typed, such as `-d`. When you pass the whole
input with `--input` or `--input-file`, the CLI reports that flag and any path for each server
issue. When you pass input field by field, the CLI reports a field's long flag or positional if the
server issue's path starts with the field's name.

The CLI exits 0 on `ok`, 1 on `refused`, 2 on `usage`, 3 on `unavailable` and 4 on `bug`. For errors
from the client, the CLI checks for oRPC `BAD_REQUEST` first and returns `usage`. Next it returns
`refused` for a declared oRPC error. A connection error or an HTTP status of 408, 429, 502, 503 or
504 gives `unavailable`, as do the corresponding oRPC codes. Any other oRPC code that maps to a 4xx
status gives `refused`. The CLI returns `bug` for all remaining errors.

Run `bun scripts/render-cli.ts` from the repo root and commit the snapshot.

```ts
// scripts/render-cli.ts
import { buildCLISnapshot } from '@zgeoff/orpc-cli';
import { cliConfig } from '../apps/cli/src/cli-config.ts';

await Bun.write('apps/cli/cli.json', buildCLISnapshot(cliConfig));
```

Place the test beside `cli-config.ts` to catch a stale snapshot.

```ts
// apps/cli/src/cli-config.test.ts
import { expect, test } from 'bun:test';
import { buildCLISnapshot } from '@zgeoff/orpc-cli';
import { cliConfig } from './cli-config.ts';

test('cli.json matches the contract and the CLI config', async () => {
  const committed = await Bun.file(new URL('../cli.json', import.meta.url)).text();

  expect(buildCLISnapshot(cliConfig), 'run `bun scripts/render-cli.ts`').toBe(committed);
});
```

```jsonc
// Excerpt from apps/cli/cli.json
{
  "commands": {
    "book lend-out": {
      "path": "book.lendOut",
      "usage": "library book lend-out <book> --member <string> [--days <integer>] [--note <string> | --note-file <path>]",
    },
    "login": { "usage": "library login <card>" },
  },
  "skipped": [
    { "path": "book.remove", "reason": "hidden" },
    { "path": "book.watch", "reason": "event-iterator" },
  ],
}
```

## Features

- A generated command uses the procedure's router path in kebab case unless you set `command` in the
  override. The CLI uses the MCP tool description, OpenAPI description or OpenAPI summary for the
  help line.
- [`@zgeoff/gunshi-schema`](../gunshi-schema) maps object input fields to flags or positionals.
  Every generated command takes its whole input from `--input <json>` or `--input-file <path>`.
- A command prints one line of JSON on stdout, or readable text with `--human`. A failure prints one
  line of JSON on stderr. For usage errors, `--human` prints one line per issue or the error message
  when there are no issues. A positional appears as `<book>` in the text.
- `runContractCLI` and `buildCLISnapshot` throw at start-up on a config that gives no working CLI,
  such as two commands that share their words. They also throw on an input whose dates the CLI can't
  tell from other text: a `Date` in a union with anything but null, under the key pattern of
  `z.looseRecord`, or in a procedure with two `.input()` schemas.
- A procedure that an override hides, or whose output is an event iterator, gets no command, and the
  snapshot lists it.
- Write a `Date` as `2026-03-14`, which means midnight in UTC, or as a date and time with its
  offset, such as `2026-03-14T12:00:00Z`. The server refuses any other text. For the flag of a field
  that may be null, write JSON: `--due '"2026-03-14"'` or `--due null`.

The server validates the full input against the procedure's schema and returns `BAD_REQUEST` for
invalid input. The CLI counts as a connection error any error whose `code` or `cause.code` is
`ECONNREFUSED`, `ECONNRESET`, `ENOTFOUND`, `ETIMEDOUT` or `ConnectionRefused`. To use another test,
pass `isConnectionError` to `runContractCLI`.
