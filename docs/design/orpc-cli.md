# CLI from an oRPC contract

An agent drives each zgeoff service through its CLI. `@zgeoff/orpc-cli` builds that CLI on gunshi
from the service's oRPC 2.0 contract, with one command per procedure, JSON on stdout and one
exit-code scheme. `@zgeoff/gunshi-schema` turns a JSON Schema into gunshi flags, for orpc-cli now
and for wringer once it switches. Each repo configures its CLI in its CLI app, never on the
contract, and writes by hand only a command no generated one fits. Build or change either package to
the contracts and constraints below.

## Shape

```mermaid
flowchart LR
  app["service CLI app (main.ts)"] -->|"runContractCLI"| cli["@zgeoff/orpc-cli"]
  cli -->|"input JSON Schema"| flags["@zgeoff/gunshi-schema"]
  wringer["@wringer/core and @wringer/gunshi"] -.->|"after its switch"| flags
  flags -->|"gunshi args"| gunshi
  cli -->|"input"| client[oRPC client]
  cli -->|"result and exit code"| app
```

## Contracts

### `@zgeoff/orpc-cli`

```ts
// a service repo's CLI app, cli-config.ts: main.ts, the render script and the test all read it
export const cliConfig = {
  name: 'boxxy',
  contract,
  overrides: {
    'item.close': {
      positionals: ['item'],
      flags: { reason: { short: 'r', fromFile: true } },
      human: (output) => `Closed ${output.item}.`,
    },
    'auth.addClient': { command: ['auth', 'clients', 'add'] },
    'attempt.bindSession': { hidden: true },
  },
  extra: { login: loginCommand },
} satisfies CLIConfig<typeof contract>;

// main.ts
const exitCode = await runContractCLI({
  ...cliConfig,
  version,
  argv: process.argv.slice(2),
  client,
  io: { writeStdout, writeStderr, readTextFile },
});
process.exitCode = exitCode;
// `boxxy item close i-12 -r "done"` prints {"item":"i-12","ended":[]} and returns 0

// @zgeoff/orpc-cli. Peer dependencies: @orpc/contract, @orpc/client and @orpc/mcp 2.0.0-beta.52,
// and gunshi 1.0.0-rc.13, each pinned exactly in the tools catalog, which gains the @orpc entries.
interface CLIConfig<TContract extends AnyContractRouter> {
  name: string;
  contract: TContract;
  overrides?: { [Path in ProcedurePath<TContract>]?: CommandOverride<TContract, Path> };
  extra?: Readonly<Record<string, ExtraCommand<TContract>>>; // keyed by command words, such as 'login' or 'item watch'
}

interface ContractCLIOptions<TContract> extends CLIConfig<TContract> {
  version: string;
  argv: readonly string[];
  client: ContractRouterClient<TContract>;
  io: CLIIO;
  isConnectionError?: (error: unknown) => boolean; // replaces the default test in Constraints
}

// Every outside effect comes through here, so tests pass fakes.
interface CLIIO {
  writeStdout: (text: string) => void;
  writeStderr: (text: string) => void;
  readTextFile: (path: string) => Promise<string>;
}

// ProcedurePath is a procedure's dotted router path, such as 'item.close'. InputField is a
// top-level field of its input, which only an object input has, and ProcedureOutput its output type.
type CommandOverride<TContract, Path> =
  | { hidden: true } // the procedure gets no command; another field beside it is a type error
  | {
      command?: readonly string[]; // the command's words, one per element, in place of the router path's
      positionals?: readonly InputField<TContract, Path>[]; // in order, as gunshi-schema's FlagOptions allows
      flags?: { [Field in InputField<TContract, Path>]?: FlagOverride }; // takes no key when the input has no field
      human?: (output: ProcedureOutput<TContract, Path>) => string;
    };

// A hand-written command, for work no procedure backs or in place of a hidden one. Its run returns the result for the CLI to print.
interface ExtraCommand<TContract> {
  description: string;
  args: Readonly<Record<string, ArgSchema>>; // gunshi's ArgSchema
  run: (context: ExtraCommandContext<TContract>) => Promise<CommandResult>;
}

interface ExtraCommandContext<TContract> {
  values: Readonly<Record<string, unknown>>; // gunshi's parsed values
  positionals: readonly string[];
  client: ContractRouterClient<TContract>;
  readTextFile: CLIIO['readTextFile'];
}

type CommandResult =
  | { kind: 'ok'; output: unknown; human?: string }
  | { kind: 'refused'; code: string; message: string; data?: unknown }
  | { kind: 'usage'; message: string; issues?: readonly FlagIssue[] } // gunshi-schema's FlagIssue, re-exported
  | { kind: 'unavailable'; message: string }
  | { kind: 'bug'; message: string };
type ExitCode = 0 | 1 | 2 | 3 | 4;
```

The CLI checks the rows from top to bottom, and the first row that matches gives the exit code:

| Result        | Exit | Comes from                                                                                                                                                                                                                  | The agent next       |
| ------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| `ok`          | 0    | the procedure's output                                                                                                                                                                                                      | uses the output      |
| `usage`       | 2    | a parse failure in the CLI, an unknown command, or an `ORPCError` with code `BAD_REQUEST`                                                                                                                                   | fixes the command    |
| `refused`     | 1    | an `ORPCError` the procedure declares, other than `BAD_REQUEST`                                                                                                                                                             | reads the error code |
| `unavailable` | 3    | a connection error; an `ORPCError` with code `TIMEOUT`, `TOO_MANY_REQUESTS`, `BAD_GATEWAY`, `SERVICE_UNAVAILABLE` or `GATEWAY_TIMEOUT`; or any other error whose `status` or `response.status` is 408, 429, 502, 503 or 504 | retries later        |
| `refused`     | 1    | any other `ORPCError` whose code `COMMON_ERROR_STATUS_MAP` maps to a 4xx status, such as `NOT_FOUND` or `UNAUTHORIZED`                                                                                                      | reads the error code |
| `bug`         | 4    | any other error, `INTERNAL_SERVER_ERROR` included                                                                                                                                                                           | reports a bug        |

```text
stdout, on ok
{"item":"i-12","ended":[]}

stderr, on every other result; with --human, a usage error prints one line per issue, or its message when it has no issues
{"error":{"kind":"refused","code":"NOT_FOUND","message":"No item i-12.","data":{"item":"i-12"}}}
{"error":{"kind":"usage","message":"Invalid input.","issues":[{"flag":"--reason","message":"Required"},{"flag":"--address","path":["town"],"message":"Required"}]}}
```

```ts
// @zgeoff/orpc-cli: pure, no I/O; sorted JSON that ends in "\n"
export function buildCLISnapshot<TContract extends AnyContractRouter>(
  config: CLIConfig<TContract>,
): string;

// a service repo's scripts/render-cli.ts, run as `bun run render:cli`
await Bun.write('apps/cli/cli.json', buildCLISnapshot(cliConfig));

// the CLI app's cli-config.test.ts, where `committed` is the text of the committed cli.json
expect(buildCLISnapshot(cliConfig), 'run `bun run render:cli`').toBe(committed);
```

```jsonc
// apps/cli/cli.json, committed; its diff shows each change to the CLI in review
{
  "commands": {
    "item close": {
      "flags": [
        // one FieldFlag per field, positionals included; `item` and `of` are left out here
        { "field": "reason", "flag": "reason", "fromFile": true, "short": "r", "type": "string", … },
      ],
      "output": { "properties": { "ended": { … }, "item": { "type": "string" } }, "type": "object" },
      "path": "item.close", // the procedure's router path, on every generated command
      "usage": "boxxy item close <item> (--reason <string> | --reason-file <path>) [--of <string>]",
    },
    "login": { "usage": "boxxy login" },
  },
  "skipped": [{ "path": "attempt.bindSession", "reason": "hidden" }],
}
```

### `@zgeoff/gunshi-schema`

```ts
// orpc-cli calls it, and wringer will after its switch; it imports nothing from oRPC or zod
const flags = buildGunshiFlags(inputJSONSchema, {
  positionals: ['item'],
  flags: { reason: { short: 'r', fromFile: true } },
});
// → { args: { item: { type: 'positional', … }, reason: { type: 'string', short: 'r', … },
//      'reason-file': { type: 'string', … } },
//    fields: [{ field: 'item', flag: 'item', type: 'string', positional: true, … }, …] }

const input = await readFlagInput(flags, parsed, { readTextFile });
// → { kind: 'ok', input: { item: 'i-12', reason: 'done' } }
//   or { kind: 'usage', message: '--reason: Give it or …', issues: [{ flag: '--reason', message: 'Give it or --reason-file, not both.' }] }
// pure; takes Standard Schema issues, such as zod's or a server's; an issue whose path starts at no field names no flag
toFlagIssues(flags.fields, [{ path: ['address', 'town'], message: 'Required' }]);
// → [{ flag: '--address', path: ['town'], message: 'Required' }]; buildUsageMessage(issues) → '--address at town: Required'

// @zgeoff/gunshi-schema. Peer dependency: gunshi 1.0.0-rc.13, pinned exactly in the tools catalog.
interface FlagOptions {
  positionals?: readonly string[]; // in order; a non-scalar field takes JSON text; only the last may be a list
  flags?: Readonly<Record<string, FlagOverride>>;
}

interface FlagOverride {
  short?: string; // one letter
  fromFile?: true; // adds --<flag>-file <path>; string and JSON-text flags only, never a positional
}

interface GunshiFlags {
  args: Readonly<Record<string, ArgSchema>>; // what gunshi parses with
  fields: readonly FieldFlag[]; // one per input field; wringer's lint will read these too
}

interface FieldFlag {
  field: string; // the input field's name
  flag: string; // the flag's name, in kebab case
  type: 'string' | 'number' | 'integer' | 'boolean' | 'json';
  choices?: readonly unknown[]; // enum values, of any JSON type
  short?: string;
  fromFile: boolean;
  repeated: boolean;
  required: boolean;
  positional: boolean;
  description?: string;
}

// The parts of gunshi's command context that the reader needs.
type ParsedFlags = Pick<
  CommandContext,
  'tokens' | 'values' | 'explicit' | 'rest' | 'validationError'
>;

type FlagInput =
  | { kind: 'ok'; input: Record<string, unknown> }
  | { kind: 'usage'; message: string; issues: readonly FlagIssue[] }; // message is one line

interface FlagIssue {
  flag?: string; // the flag as typed, with its dashes, such as '--expect-data' or '-d'; from toFlagIssues, the field's long flag
  positional?: string; // a positional's name as its usage line shows it, such as 'item'; an issue names a flag, a positional or neither
  path?: readonly (string | number)[]; // inside the flag's value, or the whole input path when no flag matches
  message: string; // the problem and its fix, such as 'Give it once. Only a flag that takes a list can repeat.'
}
```

## Constraints

### Commands and flags

- Each procedure gets one command, unless its override hides it or its output is an event iterator.
  Its words are the override's `command` when it gives one, and otherwise the router path, each
  segment in kebab case, so `item.closeAll` becomes `item close-all`.
- Each word of a `command` is lower-case letters, digits and single hyphens, starting with a letter.
  The router-path words name no command beside a `command`, and help shows only its words.
- Each command's help line is its procedure's MCP tool description, read with `@orpc/mcp`'s
  `getMcpToolMeta`. Without one, it is the procedure's OpenAPI `description`, then its `summary`,
  the order `@orpc/mcp` falls back in for a tool. MCP and the CLI show the same text, and the CLI
  app writes none.
- Each input field becomes a flag named in kebab case, with its type, description and enum choices
  taken from the input's JSON Schema (draft 2020-12). The mapping reads fields under `properties`,
  `allOf`, `anyOf` and `oneOf`. A boolean field is negatable, and an array of scalars repeats.
- A field that is not a scalar or an array of scalars takes JSON text, and its help says so.
- Every generated command also takes its whole input as JSON, from `--input <json>` or
  `--input-file <path>`, so an agent can send what flags can't, such as an empty list. `--input`
  with any field flag or positional exits 2, and with `--input` no positional is required. A
  procedure whose input is not an object takes it from `--input` or `--input-file` only.
- The CLI combines each procedure's list of input schemas with `allOf`, as `@orpc/mcp` does.
- The CLI never validates the input against the procedure's schema. gunshi-schema types each flag,
  and the server validates the whole input, so a bad value comes back as a `BAD_REQUEST`.
- The CLI reserves `--help`, `--version`, `--human`, `--input`, `--input-file`, `-h` and `-v`.
- `runContractCLI` and `buildCLISnapshot` throw at start-up when two flags of a command share a name
  or a short flag, when a flag takes a reserved name, when a flag is the `no-` form of a boolean
  flag of its command or of a reserved flag, when an extra command names a flag in camel case
  without gunshi's `toKebab`, when a `command` has no word or a word not in kebab case, when
  `hidden` is not `true` or sits beside another field, or when an override names a path or a field
  the contract lacks.
- They also throw when two commands share their words or one takes a group's word on its own,
  whether a router path, a `command` or an extra command gives the words, and the message names both
  commands. An extra command may sit inside a generated group, as `item watch` beside `item close`.
- They also throw, and name the procedure, when its input has no JSON Schema form, such as a `Date`.
- The snapshot lists each procedure with no command under `skipped`, sorted by path, with the reason
  `hidden` or `event-iterator`, and `hidden` when both hold. Any other override of an event-iterator
  procedure throws at start-up. An extra command may take a hidden procedure's words, so a CLI app
  can hand-write a command in place of a generated one.
- gunshi-schema keeps every behaviour that wringer's mapping has and tests, JSON-text positionals
  included, and wringer's mapping tests move with the code.

### Parsing

- On a line without `--help` or `--version`, these exit 2: an undeclared flag, a flag with no value,
  a missing positional, a word no positional takes, a single-value flag given twice, a value gunshi
  refuses, such as text for a number flag, and a value given to a boolean flag, such as
  `--force=false`.
- A word that starts with `-` reaches a positional only after `--`.
- When both `--<flag>` and `--<flag>-file` are given, the command exits 2. When the file can't be
  read, it exits 2 and names the path.
- A file read for `--<flag>-file` loses one trailing newline, and keeps the rest of its text.
- `--help` and `--version` win over the rest of the line: the usage or the version prints, and the
  exit code is 0, except that a value given to one of them, such as `--help=false`, exits 2.

### Output

- stdout carries one line of JSON on `ok`, or the `human` text with `--human`. A procedure that
  returns nothing prints `null`.
- `--human` with no formatter prints each top-level field as `key: value`, one per line, and prints
  any output that is not an object as JSON.
- An output with no JSON form, such as a `BigInt`, is a `bug`. A refusal's `data` with no JSON form
  is left out.
- On every other result, the CLI writes nothing to stdout and one line of JSON to stderr. With
  `--human`, a usage error writes its message, or one line per issue: its `flag` or `<positional>`,
  `at <path>` when it has a path, then `: <message>`.
- A usage error from gunshi-schema or the CLI carries one issue per problem, all from one run, with
  the `flag` as typed or the `positional` when the problem has one. An unknown command gives no
  issue. `buildUsageMessage` builds the one-line `message` from one issue, or counts them.
- On a `BAD_REQUEST`, `toFlagIssues` gives each of `data.issues` the long flag or the positional of
  the field its path starts at, and keeps the rest in `path`. An input given whole gets `--input` or
  `--input-file`, with the whole path. With no `data.issues`, the usage error has no `issues`.
- `--help`, a bare `boxxy` and a group word, such as `boxxy item`, print usage to stdout and exit 0.
  `--version` prints the version to stdout and exits 0.
- By default, a connection error is an error whose `code` or `cause.code` is `ECONNREFUSED`,
  `ECONNRESET`, `ENOTFOUND`, `ETIMEDOUT` or `ConnectionRefused`.
- The package never reads `process`, never calls `process.exit`, and never writes to stdout or
  stderr except through `io`. gunshi's own printing is switched off.

### Snapshot

- The snapshot holds each generated command's usage line, its procedure's path, each flag's
  `FieldFlag` and the full output JSON Schema, or `null` for a procedure with no output schema, and
  each extra command's usage line, with commands sorted by their words and keys sorted throughout.
  It holds no help text that gunshi writes; a flag's `description` comes from the contract.
- The same config gives the same snapshot on every build, and orpc-cli's own tests assert it.
- `buildCLISnapshot` throws when a procedure's output has no JSON Schema form, and names the
  procedure. `runContractCLI` reads no output schema, so it runs that contract.

## Decisions

- **Generate the CLI from the contract, and configure it in the CLI app.** A generated CLI loses
  nothing an agent needs, and it can't drift from the contract. CLI metadata on the contract would
  put display choices in the shared contract.
- **Build on gunshi.** atc, impz, nixie and the tools packages already use it.
- **Move wringer's flag mapping into tools,** and have wringer depend on it, so one piece of code
  turns a schema into gunshi flags. wringer keeps its own copy until it moves to gunshi 1.0.
- **Keep the flag mapping and the CLI in two packages.**
- **Use one exit-code scheme in every CLI,** the one in the result table. Exit 1 covers a standard
  refusal the contract doesn't declare, such as `UNAUTHORIZED`, because a missing login is no bug.
- **Commit a snapshot of each CLI,** so each change to it shows in review, and a later tool can walk
  it to judge a version bump.
- **A rename replaces the generated words, and a command has no second name,** because a rename is a
  break. To hand-write a command in place of a generated one, hide the procedure and give an extra
  command its words.
- **Support oRPC 2.0 only.** atc, impz and nixie move to the 2.0 beta before they adopt the package.
- **Leave MCP tools to `@orpc/mcp`.**

## Designer's calls and assumptions

- **The flag mapping reads JSON Schema, never zod.** orpc-cli gets each input's JSON Schema from
  oRPC, and wringer converts its zod schemas before it calls the package. A zod-only mapping would
  tie both callers to one schema library.
- **Results are a `kind` union that generated and extra commands both return.** One printer and one
  exit-code map serve both. An extra command that printed for itself could break the stdout rule, so
  it gets no writer.
- **An extra command appears in the snapshot by its usage line only.** Its output has no schema to
  read, and asking for one adds work to every hand-written command for little gain. The
  `architecture` skill's rule of an output schema per command covers generated commands only.
- **The error JSON on stderr is `{"error": {kind, message, …}}`.** An agent reads one shape for
  every failure, and finds the flag to change in `issues` without parsing prose. Only a caller who
  asks for `--human` gets a usage error as text.
- **The server validates the input, and the CLI doesn't.** oRPC feeds each input schema's result
  into the next, so a check of the raw input against each schema can refuse input the server
  accepts. The server's `BAD_REQUEST` already carries the issues.
- **No `--json` flag.** JSON is the default, so the flag would do nothing.
- **The snapshot holds no help text that gunshi writes.** It catches every change to a command's
  shape, and a gunshi upgrade that rewords help turns no Renovate PR red.
- **The package reads each input's JSON Schema through Standard JSON Schema,** with
  `schema['~standard'].jsonSchema.input({ target: 'draft-2020-12' })`, as `@orpc/mcp` does. zod
  4.6.7 gives it, so the package needs no zod.
- **Bun's `fetch` reports a refused connection with the code `ECONNREFUSED`.** Under Bun 1.4.3, a
  client pointed at a closed local port throws a `TypeError` whose `code` is `ECONNREFUSED`, which
  the default list holds. A test of orpc-cli checks that a refused connection exits 3.
- **The oRPC client puts the HTTP status of a gateway that isn't oRPC on `response.status`.** For a
  plain 503, the 2.0 client throws a `MalformedResponseError` whose `response.status` is 503, and
  which has no `status` of its own. The result table reads both, and a test of orpc-cli checks that
  a plain 503 through the real client exits 3.
- **A declared error is one the client marks `defined`.** The server sets that mark when the error
  matches the procedure's error map. An extra command that lets a client error through gets the same
  exit code as a generated command.
- **The package reads the OpenAPI description from the procedure's `~openapi` metadata key,** so it
  needs no `@orpc/openapi` at runtime. `getMcpToolMeta` returns only the MCP tool metadata, and the
  fallback to OpenAPI sits in `@orpc/mcp`'s registrar, which the CLI doesn't run.
- **Assumes wringer's mapping runs on the JSON Schema that `z.toJSONSchema` gives.** wringer
  converts its zod schemas that way today, before it maps them. Before moving the mapping, the
  builder runs it on the input JSON Schema of boxxy's `item.close`, `item.edit` and `item.note`.
  When a schema fails to map, the builder fixes the mapping and adds that schema to its tests.

## Accepted risks

- **A retry after a dropped connection can repeat a write that landed.** An agent that gets exit 3
  from `boxxy item note` retries, and the item gets the note twice. Whoever reads the item sees both
  notes, and so does the item's next attempt. A repeated note adds noise and changes no outcome, and
  a later note can say the first was a repeat.

## Builder decides

- The names of internal functions and files, and the layout of the snapshot.
- How the package walks the contract.
- The text of each usage error.
- How wringer's own errors and hints wrap a `usage` result from gunshi-schema.

## Out of scope

- MCP tools: `@orpc/mcp` builds them.
- A check that reads a snapshot's diff and judges whether a change is a break.
- Shell completion, interactive prompts and reading a flag from stdin. Agents use none of them.
- Each repo's move to the packages, with its render script and snapshot test, and wringer's move to
  gunshi 1.0 and its switch to `@zgeoff/gunshi-schema`.
- The first npm publish of each package, which the owner runs.
