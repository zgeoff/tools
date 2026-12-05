# CLI from an oRPC contract

An agent drives each zgeoff service through its CLI, and each repo builds that CLI by hand, with its
own JSON output, flags and exit codes. A new package, `@zgeoff/orpc-cli`, builds a gunshi CLI from
an oRPC 2.0 contract: one command per procedure, JSON on stdout, and one exit-code scheme. Each repo
configures the CLI in its CLI app, never on the contract, and writes by hand only the commands no
procedure backs.

## Shape

```mermaid
flowchart LR
  main["CLI app main.ts"] -->|"runContractCLI"| build[build commands]
  contract[oRPC contract] --> build
  overrides[app overrides and extra commands] --> build
  build --> gunshi[gunshi parses argv]
  gunshi --> call[call the procedure through the client]
  call --> print[print the result]
  print -->|"exit code"| main
```

## Contracts

```ts
// apps/cli main.ts in a service repo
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
// @zgeoff/orpc-cli
interface ContractCLIOptions<TContract extends AnyContractRouter> {
  name: string;
  version: string;
  argv: readonly string[];
  contract: TContract; // oRPC 2.0 only
  client: ContractRouterClient<TContract>;
  io: CLIIO;
  overrides?: { [Path in ProcedurePath<TContract>]?: CommandOverride<TContract, Path> };
  extra?: Readonly<Record<string, ExtraCommand>>; // keyed by command words, such as 'login' or 'auth login'
}

// Every outside effect comes through here, so tests pass fakes.
interface CLIIO {
  writeStdout(text: string): void;
  writeStderr(text: string): void;
  readTextFile(path: string): Promise<string>; // for a fromFile flag
}

// Keyed by the procedure's dotted router path, such as 'item.close'.
interface CommandOverride<TContract, Path> {
  positionals?: readonly InputField<TContract, Path>[]; // in order; each leaves the flags
  flags?: { [Field in InputField<TContract, Path>]?: FlagOverride };
  human?: (output: ProcedureOutput<TContract, Path>) => string;
}

interface FlagOverride {
  short?: string; // one letter
  fromFile?: true; // also accept --<flag>-file <path>; the file's text becomes the value
}

// A hand-written command: a gunshi command whose run returns a CommandResult.
interface ExtraCommand {
  description: string;
  args: Readonly<Record<string, ArgSchema>>; // gunshi's ArgSchema
  run(context: CommandContext): Promise<CommandResult>;
}

type CommandResult =
  | { kind: 'ok'; output: unknown; human?: string } // exit 0
  | { kind: 'refused'; code: string; message: string; data?: unknown } // exit 1
  | { kind: 'usage'; message: string } // exit 2
  | { kind: 'unavailable'; message: string } // exit 3
  | { kind: 'bug'; message: string }; // exit 4

type ExitCode = 0 | 1 | 2 | 3 | 4;
```

```ts
// @zgeoff/orpc-cli, for the CLI app's tests
const snapshot = await buildCLISnapshot({ name: 'boxxy', contract, overrides, extra });
// → { commands: { 'item close': { help: 'Usage: boxxy item close <item> [OPTIONS]…', output: { type: 'object', … } }, … } }
expect(snapshot).toMatchSnapshot(); // the repo commits the snapshot file
```

```text
stderr, on every result but ok
{"error":{"kind":"refused","code":"NOT_FOUND","message":"No item i-12.","data":{"item":"i-12"}}}
```

## Constraints

- Each procedure gets one command. Its words are the router path, each segment in kebab case, so
  `item.closeAll` becomes `item close-all`.
- Each input field becomes a flag named in kebab case, with its type, its description and its enum
  choices taken from the input's JSON Schema. A boolean field is negatable, and an array of scalars
  is a repeated flag.
- A field whose type is not a scalar or an array of scalars takes JSON text, and its help says so.
- gunshi only types the flags. The procedure's input schema validates the whole input before the
  call, and a failure prints each field's path and exits 2.
- An undeclared flag, a flag with no value, a missing positional and a word no positional takes each
  exit 2.
- When both `--<flag>` and `--<flag>-file` are given, the command exits 2. When the file can't be
  read, it exits 2 and names the path.
- A procedure whose output is an event iterator gets no command. The app writes it as an extra
  command.
- An extra command's words never match a generated command's words. `runContractCLI` throws at
  start-up when they do.
- stdout carries only the result: one line of JSON for `ok`, or the `human` text with `--human`.
  Every other result writes one line of JSON to stderr, and nothing to stdout.
- `--human` with no `human` formatter prints each top-level output field as `key: value`, one per
  line.
- A defined `ORPCError` from the client is `refused`. An input validation error is `usage`. A failed
  connection, `SERVICE_UNAVAILABLE`, `TOO_MANY_REQUESTS`, `BAD_GATEWAY` and `GATEWAY_TIMEOUT` are
  `unavailable`. Any other error is `bug`.
- The package never reads `process`, never calls `process.exit`, and never writes to stdout or
  stderr except through `io`.
- `buildCLISnapshot` takes each command's help text from gunshi's `generate` and its output schema
  from the procedure's output JSON Schema, with keys in sorted order, so the same contract gives the
  same snapshot.

## Decisions

- **Generate the CLI from the contract, and configure it in the CLI app.** CLIs serve agents, so a
  generated CLI loses nothing a reader needs, and it can't drift from the contract. CLI metadata on
  the contract would put display choices in the shared contract.
- **Build on gunshi.** atc, impz, nixie and the tools packages already use it.
- **Move wringer's flag mapping into this package.** `@wringer/gunshi` then depends on it, so one
  piece of code turns a schema into gunshi flags.
- **Use one exit-code scheme in every CLI.** On each code, an agent takes one next step: on 1 it
  reads the error, on 2 it fixes the command, on 3 it retries later, and on 4 it reports a bug.
- **Support oRPC 2.0 only.** `@orpc/mcp` needs 2.0 too. atc, impz and nixie move to the 2.0 beta
  before they adopt the package.
- **Leave MCP tools to `@orpc/mcp`.**

## Designer's calls and assumptions

- **Results are a `kind` union that both generated and extra commands return.** One printer and one
  exit-code map serve both. Letting an extra command print and exit for itself would let it break
  the stdout rule.
- **The error JSON on stderr is `{"error": {kind, code, message, data}}`.** An agent reads one shape
  for every failure. Printing the error as text would make the agent parse prose.
- **No `--json` flag.** JSON is the default, so the flag would do nothing.
- **Assumes wringer's mapping works from a JSON Schema.** wringer builds its flags from a registry
  of paths and zod schemas, and the package reads each procedure's input through Standard JSON
  Schema, as `@orpc/mcp` does. Before moving the mapping, the builder runs it against the JSON
  Schema of three boxxy procedures. When it needs zod itself, the builder converts it to read JSON
  Schema, and keeps wringer's tests passing.
- **Assumes gunshi's `generate` gives stable text.** Before committing a snapshot, the builder runs
  `buildCLISnapshot` twice on boxxy's contract and compares. When the text differs between runs, the
  snapshot keeps only the usage line and the flag list.

## Accepted risks

- **A gunshi upgrade changes the help text in every repo's snapshot.** It reaches the agent that
  opens the Renovate PR, which sees the snapshot diff in CI and regenerates it.

## Builder decides

- The names of internal functions and files.
- How the package walks the contract, such as with `walkProcedureContractsSync`.
- The text of each usage error.
- The layout of the snapshot file.

## Out of scope

- MCP tools: `@orpc/mcp` builds them.
- Shell completion and interactive prompts. Agents use neither.
- Each repo's move to the package. Each repo's own work items cover it.

## Open questions

None.
