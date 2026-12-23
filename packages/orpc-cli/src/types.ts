import type {
  AnyContractRouter,
  AnyProcedureContract,
  AnySchema,
  ContractRouterClient,
  ErrorMap,
  InferSchemaInput,
  InferSchemaOutput,
  ProcedureContract,
} from '@orpc/contract';
import type { FlagIssue, FlagOverride, GunshiFlags } from '@zgeoff/gunshi-schema';
import type { ArgSchema } from 'gunshi';

export interface CLIConfig<TContract extends AnyContractRouter> {
  name: string;
  contract: TContract;
  overrides?: { [Path in ProcedurePath<TContract>]?: CommandOverride<TContract, Path> };

  // Keyed by command words, such as `login` or `item watch`.
  extra?: Readonly<Record<string, ExtraCommand<TContract>>>;
}

export interface ContractCLIOptions<
  TContract extends AnyContractRouter,
> extends CLIConfig<TContract> {
  version: string;
  argv: readonly string[];
  client: ContractRouterClient<TContract>;
  io: CLIIO;

  // Replaces the default test for a connection error.
  isConnectionError?: (error: unknown) => boolean;
}

export interface CLIIO {
  writeStdout: (text: string) => void;
  writeStderr: (text: string) => void;
  readTextFile: (path: string) => Promise<string>;
}

// A procedure's dotted router path, such as `item.close`.
export type ProcedurePath<TContract> = TContract extends AnyProcedureContract
  ? never
  : {
      [Key in keyof TContract & string]: TContract[Key] extends AnyProcedureContract
        ? Key
        : `${Key}.${ProcedurePath<TContract[Key]>}`;
    }[keyof TContract & string];

type ProcedureAt<TContract, Path> = Path extends `${infer Head}.${infer Rest}`
  ? Head extends keyof TContract
    ? ProcedureAt<TContract[Head], Rest>
    : never
  : Path extends keyof TContract
    ? TContract[Path]
    : never;

// Only an object has fields: a string's keys are its methods, and a list's its indexes.
type KeyOfEach<TInput> = TInput extends readonly unknown[]
  ? never
  : TInput extends object
    ? keyof TInput & string
    : never;

// A top-level field of the procedure's input.
export type InputField<TContract, Path> =
  ProcedureAt<TContract, Path> extends ProcedureContract<infer TInputSchema, AnySchema, ErrorMap>
    ? KeyOfEach<InferSchemaInput<TInputSchema>>
    : never;

// A mapped type over no field is `{}`, which takes any key, so an input with no field gets a
// record that takes none.
type FlagOverrides<Field extends string> = [Field] extends [never]
  ? Readonly<Record<string, never>>
  : Readonly<Partial<Record<Field, FlagOverride>>>;

export type ProcedureOutput<TContract, Path> =
  ProcedureAt<TContract, Path> extends ProcedureContract<AnySchema, infer TOutputSchema, ErrorMap>
    ? InferSchemaOutput<TOutputSchema>
    : never;

// A hidden procedure gets no command, so its override takes no other field.
export type CommandOverride<TContract, Path> =
  | {
      hidden: true;
      command?: never;
      positionals?: never;
      flags?: never;
      human?: never;
    }
  | {
      hidden?: never;

      // The command's words, one kebab-case word per element, in place of the router path's.
      command?: readonly string[];

      // In order.
      positionals?: readonly InputField<TContract, Path>[];
      flags?: FlagOverrides<InputField<TContract, Path>>;
      human?: (output: ProcedureOutput<TContract, Path>) => string;
    };

// A hand-written command, for work no procedure backs. It returns its result, and the CLI prints it.
export interface ExtraCommand<TContract extends AnyContractRouter> {
  description: string;
  args: Readonly<Record<string, ArgSchema>>;
  run: (context: ExtraCommandContext<TContract>) => Promise<CommandResult>;
}

export interface ExtraCommandContext<TContract extends AnyContractRouter> {
  values: Readonly<Record<string, unknown>>;
  positionals: readonly string[];
  client: ContractRouterClient<TContract>;
  readTextFile: CLIIO['readTextFile'];
}

export type CommandResult =
  | { kind: 'ok'; output: unknown; human?: string }
  | { kind: 'refused'; code: string; message: string; data?: unknown }
  | UsageResult
  | { kind: 'unavailable'; message: string }
  | { kind: 'bug'; message: string };

export interface UsageResult {
  kind: 'usage';
  message: string;

  // One per problem, each with the flag to change when the problem has one.
  issues?: readonly FlagIssue[];
}

export type ExitCode = 0 | 1 | 2 | 3 | 4;

// The config as the package's own code reads it, with no type taken from the contract.
export interface PlanConfig<TClient> {
  name: string;
  contract: unknown;
  overrides?: Readonly<Record<string, PlanOverride | undefined>> | undefined;
  extra?: Readonly<Record<string, PlanExtraCommand<TClient>>> | undefined;
}

export interface PlanOverride {
  hidden?: unknown;
  command?: readonly string[] | undefined;
  positionals?: readonly string[] | undefined;
  flags?: Readonly<Record<string, FlagOverride | undefined>> | undefined;
  human?: ((output: never) => string) | undefined;
}

export interface PlanExtraCommand<TClient> {
  description: string;
  args: Readonly<Record<string, ArgSchema>>;
  run: (context: PlanExtraContext<TClient>) => Promise<CommandResult>;
}

export interface PlanExtraContext<TClient> {
  values: Readonly<Record<string, unknown>>;
  positionals: readonly string[];
  client: TClient;
  readTextFile: CLIIO['readTextFile'];
}

export interface RunOptions<TClient> extends PlanConfig<TClient> {
  version: string;
  argv: readonly string[];
  client: TClient;
  io: CLIIO;
  isConnectionError?: ((error: unknown) => boolean) | undefined;
}

export type InputKind = 'none' | 'object' | 'value';

export interface GeneratedCommand {
  kind: 'generated';
  words: readonly string[];
  path: readonly string[];
  procedure: AnyProcedureContract;
  description: string | undefined;
  inputKind: InputKind;

  // The JSON Schema of the whole input. A procedure with no input has none.
  inputSchema: Readonly<Record<string, unknown>> | undefined;
  flags: GunshiFlags;
  override: PlanOverride | undefined;
}

export interface PlannedExtraCommand<TClient> {
  kind: 'extra';
  words: readonly string[];
  command: PlanExtraCommand<TClient>;
}

export type PlannedCommand<TClient> = GeneratedCommand | PlannedExtraCommand<TClient>;

export interface SkippedProcedure {
  path: string;
  reason: 'event-iterator' | 'hidden';
}

export interface CLIPlan<TClient> {
  commands: readonly PlannedCommand<TClient>[];
  skipped: readonly SkippedProcedure[];
}
