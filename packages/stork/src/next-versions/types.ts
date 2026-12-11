export interface WorkspacePackage {
  // Relative to the repo root, such as `packages/client`.
  readonly folder: string;
  readonly manifest: Readonly<Record<string, unknown>>;
}

export interface NextPackage {
  readonly folder: string;
  readonly name: string;
  readonly version: string;
  readonly manifest: Readonly<Record<string, unknown>>;
}
