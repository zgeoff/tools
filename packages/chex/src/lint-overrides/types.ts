export interface TrackedTree {
  // Each tracked link, with the target text it holds.
  readonly links: ReadonlyMap<string, string>;

  // Each tracked file that is no link.
  readonly files: ReadonlySet<string>;

  // Each folder that holds a tracked file or link, at any depth.
  readonly directories: ReadonlySet<string>;
}

export interface TreeEntry {
  readonly path: string;
  readonly isLink: boolean;
}

export interface LintOverrideFinding {
  // Relative to the repo root.
  readonly path: string;

  readonly message: string;
}

export interface ConfigReference {
  // The path as written against the folder of the referring file, with each `..` kept in place.
  readonly path: string;

  // True for a reference that may name a package, and so may leave no tracked file.
  readonly isOptional: boolean;
}
