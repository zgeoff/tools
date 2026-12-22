// The shellScripts key of chex.config.ts at the repo root
export interface ShellScriptsConfig {
  // each shell script the repo keeps, with the reason it is no TypeScript script. Each key is one
  // file's path relative to the repo root: a folder or a glob allows nothing.
  readonly allowed: Readonly<Record<string, string>>;
}

export interface ShellScript {
  readonly path: string;

  // a bats suite, which a bun test replaces
  readonly isBats: boolean;
}
