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

```sh
bun add @zgeoff/orpc-cli @orpc/client @orpc/contract @orpc/mcp gunshi
```

## Usage

Configure the CLI in one file, which the entry point, the snapshot script and its test all read:

```ts
// cli-config.ts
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
$ library book lend-out b-7 --member m-2 --days soon --human
--days: Give it a number, not `soon`.
```

Each `issues` entry is a `FlagIssue`, with the `flag` or the `positional` to change, the `path`
inside its value when the problem sits there, and a `message`. A flag the CLI refuses keeps the
dashes you typed, such as `-d`, and a field the server refuses gets its long flag, such as `--days`,
or its positional's name, such as `book`. When you give the whole input in `--input` or
`--input-file`, each server issue gets that flag, with the whole path. An issue about no flag, such
as a word the command doesn't take, names neither, and neither does a server issue whose path starts
at no field of the command. The CLI exits 0 on `ok`, 1 on `refused`, 2 on `usage`, 3 on
`unavailable` and 4 on `bug`. See the [design](../../docs/design/orpc-cli.md#zgeofforpc-cli) for the
table of which error gives which result.

Commit a snapshot of the CLI, and fail the tests when it is stale:

```ts
// scripts/render-cli.ts, run as `bun run render:cli`
import { buildCLISnapshot } from '@zgeoff/orpc-cli';
import { cliConfig } from '../apps/cli/src/cli-config.ts';

await Bun.write('apps/cli/cli.json', buildCLISnapshot(cliConfig));
```

```ts
// cli-config.test.ts
import { expect, test } from 'bun:test';
import { buildCLISnapshot } from '@zgeoff/orpc-cli';
import { cliConfig } from './cli-config.ts';

test('cli.json matches the contract and the CLI config', async () => {
  const committed = await Bun.file(new URL('../cli.json', import.meta.url)).text();

  expect(buildCLISnapshot(cliConfig), 'run `bun run render:cli`').toBe(committed);
});
```

```jsonc
// cli.json, with each generated command's flags and output schema left out here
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

- Each procedure gets a command named for its router path in kebab case, or for the `command` of its
  override, with the procedure's MCP tool description, or its OpenAPI description or summary, as the
  help line.
- [`@zgeoff/gunshi-schema`](../gunshi-schema) maps each input field to a typed flag, and every
  generated command takes its whole input from `--input <json>` or `--input-file <path>`.
- A command prints one line of JSON on stdout, or readable text with `--human`. A failure prints one
  line of JSON on stderr, and with `--human`, a usage error prints one line per issue instead. In a
  usage error's text, a flag reads as typed, such as `-d`, and a positional as `<book>`.
- `runContractCLI` and `buildCLISnapshot` throw at start-up on a config that gives no working CLI,
  such as two commands that share their words.
- A procedure that an override hides, or whose output is an event iterator, gets no command, and the
  snapshot lists it.

The CLI checks no input against the procedure's schema. The server validates it, and its refusal
comes back as a `usage` result. The CLI counts as a connection error any error whose `code` or
`cause.code` is `ECONNREFUSED`, `ECONNRESET`, `ENOTFOUND`, `ETIMEDOUT` or `ConnectionRefused`. To
use another test, pass `isConnectionError` to `runContractCLI`.
