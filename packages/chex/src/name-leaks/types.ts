// The default export of name-leaks.config.ts at the repo root
export interface NameLeaksConfig {
  // the folders the check reads, relative to the repo root, such as packages/core/src
  readonly folders: readonly string[];

  // the names that the code in those folders may not hold
  readonly names: readonly string[];

  // files the check does not read, relative to the repo root
  readonly skip?: readonly string[];

  // names that are ordinary words, which an identifier of that word alone does not hold
  readonly plainWords?: readonly string[];

  // identifiers that are never a hit, such as a platform API's `searchParams`
  readonly ignoredIdentifiers?: readonly string[];

  // the places where a name is no leak
  readonly exceptions?: readonly NameException[];

  // for each name, the paths of the code that the name belongs to
  readonly owned?: Readonly<Record<string, readonly string[]>>;
}

export interface NameException {
  // a folder or one file, relative to the repo root
  readonly where: string;

  readonly names: readonly string[];

  // why the name is no leak there; the check ignores it
  readonly reason?: string;
}

export interface NameLeak {
  readonly file: string;
  readonly name: string;
}

export interface WordLists {
  readonly plainWords: readonly string[];
  readonly ignoredIdentifiers: readonly string[];
}
