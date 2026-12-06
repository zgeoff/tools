# CLI from an oRPC contract

An agent drives each zgeoff service through its CLI, and each repo builds that CLI by hand, with its
own JSON output, flags and exit codes. Two new packages replace that work. `@zgeoff/orpc-cli` builds
a gunshi CLI from an oRPC 2.0 contract: one command per procedure, JSON on stdout, and one exit-code
scheme. `@zgeoff/gunshi-schema` turns a JSON Schema into gunshi flags, for orpc-cli and for wringer.
Each repo configures its CLI in its CLI app, never on the contract, and writes by hand only the
commands no procedure backs.

## Shape

```mermaid
flowchart LR
  app["service CLI app (main.ts)"] -->|"runContractCLI"| cli["@zgeoff/orpc-cli"]
  cli -->|"input JSON Schema"| flags["@zgeoff/gunshi-schema"]
  wringer["@wringer/core and @wringer/gunshi"] -->|"input JSON Schema"| flags
  flags -->|"gunshi args"| gunshi
  cli -->|"validated input"| client[oRPC client]
  cli -->|"result and exit code"| app
```

## Contracts

### `@zgeoff/orpc-cli`

```ts
// a service repo's CLI app, main.ts
const exitCode = await runContractCLI({
  name: 'boxxy',
  version,
  argv: process.argv.slice(2),
  contract,
  client,
  io: { writeStdout, writeStderr, readTextFile },
  overrides: {
    'item.close': {
      positionals: ['item'],
      flags: { reason: { short: 'r', fromFile: true } },
      human: (output) => `Closed ${output.item}.`,
    },
  },
  extra: { login: loginCommand },
});
process.exitCode = exitCode;
// `boxxy item close i-12 -r "done"` prints {"item":"i-12","closedAt":1764979200000} and returns 0
```

```ts
// @zgeoff/orpc-cli; oRPC 2.0 (@orpc/contract and @orpc/client) as peer dependencies
interface ContractCLIOptions<TContract extends AnyContractRouter> {
  name: string;
  version: string;
  argv: readonly string[];
  contract: TContract;
  client: ContractRouterClient<TContract>;
  io: CLIIO;
  overrides?: { [Path in ProcedurePath<TContract>]?: CommandOverride<TContract, Path> };
  extra?: Readonly<Record<string, ExtraCommand<TContract>>>; // keyed by command words, such as 'login' or 'item watch'
  isConnectionError?: (error: unknown) => boolean; // replaces the default test in Constraints
}

// Every outside effect comes through here, so tests pass fakes.
interface CLIIO {
  writeStdout(text: string): void;
  writeStderr(text: string): void;
  readTextFile(path: string): Promise<string>;
}

// ProcedurePath is a procedure's dotted router path, such as 'item.close'. InputField is a
// top-level field of its input, and ProcedureOutput its output type.
interface CommandOverride<TContract, Path> {
  positionals?: readonly InputField<TContract, Path>[]; // in order, as gunshi-schema's FlagOptions allows
  flags?: { [Field in InputField<TContract, Path>]?: FlagOverride };
  human?: (output: ProcedureOutput<TContract, Path>) => string;
}

// A hand-written command, for work no procedure backs.
interface ExtraCommand<TContract> {
  description: string;
  args: Readonly<Record<string, ArgSchema>>; // gunshi's ArgSchema
  run(context: ExtraCommandContext<TContract>): Promise<CommandResult>;
}

interface ExtraCommandContext<TContract> {
  values: Readonly<Record<string, unknown>>; // gunshi's parsed values
  positionals: readonly string[];
  client: ContractRouterClient<TContract>;
  io: CLIIO;
}

type CommandResult =
  | { kind: 'ok'; output: unknown; human?: string }
  | { kind: 'refused'; code: string; message: string; data?: unknown }
  | { kind: 'usage'; message: string; issues?: readonly InputIssue[] }
  | { kind: 'unavailable'; message: string }
  | { kind: 'bug'; message: string };

interface InputIssue {
  path: readonly (string | number)[]; // the field's path in the input, such as ['reason']
  message: string;
}

type ExitCode = 0 | 1 | 2 | 3 | 4;
```

Each result maps to one exit code, and an agent takes one next step on each. The CLI checks the rows
from top to bottom, and the first row that matches wins:

| Result        | Exit | Comes from                                                                                                                                             | The agent next       |
| ------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------- |
| `ok`          | 0    | the procedure's output                                                                                                                                 | uses the output      |
| `usage`       | 2    | a parse or validation failure in the CLI, an unknown command, or an `ORPCError` with code `BAD_REQUEST`                                                | fixes the command    |
| `unavailable` | 3    | a connection error, or an `ORPCError` with code `TIMEOUT`, `TOO_MANY_REQUESTS`, `BAD_GATEWAY`, `SERVICE_UNAVAILABLE` or `GATEWAY_TIMEOUT`              | retries later        |
| `bug`         | 4    | an `ORPCError` with code `INTERNAL_SERVER_ERROR`                                                                                                       | reports a bug        |
| `refused`     | 1    | any other `ORPCError` that the procedure declares, or whose code `COMMON_ERROR_STATUS_MAP` maps to a 4xx status, such as `NOT_FOUND` or `UNAUTHORIZED` | reads the error code |
| `bug`         | 4    | any other error                                                                                                                                        | reports a bug        |

```text
stdout, on ok
{"item":"i-12","closedAt":1764979200000}

stderr, on every other result
{"error":{"kind":"refused","code":"NOT_FOUND","message":"No item i-12.","data":{"item":"i-12"}}}
{"error":{"kind":"usage","message":"Invalid input.","issues":[{"path":["reason"],"message":"Required"}]}}
```

```ts
// @zgeoff/orpc-cli, for the CLI app's tests; the repo commits the snapshot
const snapshot = buildCLISnapshot({ name: 'boxxy', contract, overrides, extra });
expect(snapshot).toMatchSnapshot();
// {
//   commands: {
//     'item close': {
//       usage: 'boxxy item close <item> (--reason <string> | --reason-file <path>)',
//       flags: [{ field: 'reason', flag: 'reason', short: 'r', type: 'string', required: true, fromFile: true,
//                 description: 'Why the item closes.' }],
//       output: { type: 'object', properties: { … } },
//     },
//   },
//   skipped: [{ path: 'item.watch', reason: 'event-iterator' }],
// }
```

### `@zgeoff/gunshi-schema`

```ts
// orpc-cli and wringer both call it; it imports nothing from oRPC or zod
const flags = buildGunshiFlags(inputJSONSchema, {
  positionals: ['item'],
  flags: { reason: { short: 'r', fromFile: true } },
});
// → { args: { item: { type: 'positional', … }, reason: { type: 'string', short: 'r', … },
//      'reason-file': { type: 'string', … } },
//    fields: [{ field: 'item', flag: 'item', type: 'string', positional: true, … }, …] }

const input = await readFlagInput(flags, parsed, { readTextFile });
// → { kind: 'ok', input: { item: 'i-12', reason: 'done' } }
//   or { kind: 'usage', message: 'Give --reason or --reason-file, not both.' }
```

```ts
// @zgeoff/gunshi-schema; gunshi 1.0 as a peer dependency
interface FlagOptions {
  positionals?: readonly string[]; // in order; scalar fields, then at most one array of scalars last
  flags?: Readonly<Record<string, FlagOverride>>;
}

interface FlagOverride {
  short?: string; // one letter
  fromFile?: true; // adds --<flag>-file <path>; string and JSON-text flags only, never a positional
}

interface GunshiFlags {
  args: Readonly<Record<string, ArgSchema>>; // what gunshi parses with
  fields: readonly FieldFlag[]; // one per input field; wringer's lint reads these too
}

interface FieldFlag {
  field: string; // the input field's name
  flag: string; // the flag's name, in kebab case
  type: 'string' | 'number' | 'integer' | 'boolean' | 'json';
  choices?: readonly string[];
  short?: string;
  fromFile: boolean;
  repeated: boolean;
  required: boolean;
  positional: boolean;
  description?: string;
}

// The parts of gunshi's command context that the reader needs.
type ParsedFlags = Pick<CommandContext, 'tokens' | 'values' | 'explicit' | 'rest'>;

type FlagInput =
  | { kind: 'ok'; input: Record<string, unknown> }
  | { kind: 'usage'; message: string };
```

## Constraints

### Commands and flags

- Each procedure gets one command. Its words are the router path, each segment in kebab case, so
  `item.closeAll` becomes `item close-all`.
- Each input field becomes a flag named in kebab case, with its type, description and enum choices
  taken from the input's JSON Schema (draft 2020-12). A boolean field is negatable, and an array of
  scalars is a repeated flag.
- A field that is not a scalar or an array of scalars takes JSON text, and its help says so.
- A procedure with no input gets no flags. A procedure whose input is not an object takes it whole
  from one `--input` flag, as JSON text.
- oRPC 2.0 holds a list of input schemas on each procedure. The CLI combines them with `allOf`, as
  `@orpc/mcp` does, so the command takes the fields of all of them.
- gunshi only types the flags. The input schema validates the whole input before the call, and the
  client gets the input as the flags gave it, since the server validates it again.
- The CLI reserves the flags `--help`, `--version` and `--human`, and the short flag `-h`.
- `runContractCLI` and `buildCLISnapshot` throw at start-up when two flags of a command share a name
  or a short flag, when a flag takes a reserved name, when two commands share their words, when an
  extra command takes a group's word on its own, or when an override names a path or a field the
  contract lacks. An extra command may sit inside a generated group, such as `item watch` beside
  `item close`.
- They also throw at start-up when a procedure's input has no JSON Schema form, such as a `Date`
  field, and name the procedure.
- A procedure whose output is an event iterator gets no command, and the snapshot lists it under
  `skipped`.

### Parsing

- These exit 2: an undeclared flag, a flag with no value, a missing positional, a word no positional
  takes, a single-value flag given twice, and a value given to a boolean flag, such as
  `--force=false`.
- A word that starts with `-` reaches a positional only after `--`.
- When both `--<flag>` and `--<flag>-file` are given, the command exits 2. When the file can't be
  read, it exits 2 and names the path.
- A file read for `--<flag>-file` loses one trailing newline, and keeps the rest of its text.

### Output

- stdout carries one line of JSON on `ok`, or the `human` text with `--human`. A procedure that
  returns nothing prints `null`.
- `--human` with no formatter prints each top-level field as `key: value`, one per line, and prints
  any output that is not an object as JSON.
- Every other result writes one line of JSON to stderr, and nothing to stdout. `code` and `data`
  appear on `refused` only, and `issues` on `usage` only. On a `BAD_REQUEST`, `issues` comes from
  the error's `data.issues`, and is left out when the server sent none.
- `--help`, a bare `boxxy` and a group word, such as `boxxy item`, print usage to stdout and exit 0.
  `--version` prints the version to stdout and exits 0. An unknown command is `usage`.
- By default, a connection error is an error whose `code` or `cause.code` is `ECONNREFUSED`,
  `ECONNRESET`, `ENOTFOUND`, `ETIMEDOUT` or `ConnectionRefused`.
- The package never reads `process`, never calls `process.exit`, and never writes to stdout or
  stderr except through `io`. gunshi's own printing is switched off.

### Snapshot

- `buildCLISnapshot` holds each command's usage line, each flag's `FieldFlag` and the output JSON
  Schema, with commands sorted by their words and keys sorted throughout, so the same contract gives
  the same snapshot. It holds no help prose, so a gunshi upgrade that only rewords help leaves it
  unchanged.

## Decisions

- **Generate the CLI from the contract, and configure it in the CLI app.** CLIs serve agents, so a
  generated CLI loses nothing a reader needs, and it can't drift from the contract. CLI metadata on
  the contract would put display choices in the shared contract.
- **Build on gunshi.** atc, impz, nixie and the tools packages already use it.
- **Move wringer's flag mapping into tools,** and have wringer depend on it, so one piece of code
  turns a schema into gunshi flags. The mapping and its tests move into `@zgeoff/gunshi-schema`
  first. wringer keeps its own copy until it moves to gunshi 1.0, then switches.
- **Keep the flag mapping and the CLI in two packages.**
- **Use one exit-code scheme in every CLI,** the one in the result table.
- **Support oRPC 2.0 only.** atc, impz and nixie move to the 2.0 beta before they adopt the package.
- **Leave MCP tools to `@orpc/mcp`.**

## Designer's calls and assumptions

- **The flag mapping reads JSON Schema, never zod.** orpc-cli gets each input's JSON Schema from
  oRPC, and wringer converts its zod schemas before it calls the package. A zod-only mapping would
  tie both callers to one schema library.
- **Results are a `kind` union that generated and extra commands both return.** One printer and one
  exit-code map serve both. Letting an extra command print and exit for itself would let it break
  the stdout rule.
- **The error JSON on stderr is `{"error": {kind, message, …}}`.** An agent reads one shape for
  every failure, and the validation issues as data. Printing the error as text would make the agent
  parse prose.
- **No `--json` flag.** JSON is the default, so the flag would do nothing.
- **The snapshot holds no help prose.** It catches every change to a command's shape, and a gunshi
  upgrade that rewords help never turns a Renovate PR red in every repo that uses the package.
- **The package reads each input's JSON Schema through Standard JSON Schema,** with
  `schema['~standard'].jsonSchema.input({ target: 'draft-2020-12' })`, as `@orpc/mcp` does. zod
  4.6.7 gives it, so the package needs no zod.
- **Assumes Bun's `fetch` reports a refused connection with the code `ConnectionRefused`.** Before
  building the default connection test, the builder points a client at a closed port and reads the
  error. When the code differs, the builder adds the code Bun gives to the default list.
- **Assumes wringer's mapping runs on the JSON Schema that `z.toJSONSchema` gives.** wringer
  converts its zod schemas that way today, before it maps them. Before moving the mapping, the
  builder runs it on the JSON Schema of the same three boxxy procedures. When a schema fails to map,
  the builder fixes the mapping and adds that schema to its tests.

## Builder decides

- The names of internal functions and files, and the snapshot file's layout.
- The exact peer range for gunshi and oRPC, and the gunshi release candidate the tools catalog pins.
- How the package walks the contract.
- The text of each usage error.
- How wringer's own errors and hints wrap a `usage` result from gunshi-schema.

## Out of scope

- MCP tools: `@orpc/mcp` builds them.
- Shell completion, interactive prompts and reading a flag from stdin. Agents use none of them.
- Each repo's move to the packages, wringer's move to gunshi 1.0 and its switch to
  `@zgeoff/gunshi-schema` included. Each repo's own work items cover it.
- The first npm publish of each package, which the owner runs.

## Open questions

None.
