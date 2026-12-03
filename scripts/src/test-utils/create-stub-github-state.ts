import { createHash } from 'node:crypto';

// A file is its text, a symlink, or text with a mode.
export type StubFileSpec =
  | string
  | { readonly symlink: string }
  | { readonly text: string; readonly mode: string };

export interface StubTreeEntry {
  readonly sha: string;
  readonly mode: string;
}

export type StubTree = ReadonlyMap<string, StubTreeEntry>;

export interface StubCommit {
  readonly tree: string;
  readonly parents: readonly string[];
  readonly login: string;
  readonly message: string;

  // True for a commit that GitHub signed, as it does for a commit an App writes through the API.
  readonly isVerified: boolean;
}

// What a token was minted for: one repo of an installation, with the permissions it asked for.
export interface StubToken {
  readonly scope: string;
  readonly installation: number;
  readonly permissions: Readonly<Record<string, string>>;
}

export interface StubPullRequest {
  readonly number: number;
  readonly nodeID: string;
  readonly head: string;
  readonly base: string;
  title: string;
  body: string;
  state: 'open' | 'closed';
  autoMergeHead: string | null;
}

export interface StubRepo {
  readonly installation: number;
  readonly isArchived: boolean;
  readonly isTruncated: boolean;
  readonly isFolderTruncated: boolean;
  readonly refs: Map<string, string>;
  readonly pulls: StubPullRequest[];
}

export interface StubRepoOptions {
  readonly files: Readonly<Record<string, StubFileSpec>>;

  // The installation of the App that holds the repo; 1 when unset.
  readonly installation?: number;
  readonly isArchived?: boolean;

  // Answers a recursive tree read as truncated, so the reader walks the folders.
  readonly truncatesTrees?: boolean;

  // Answers a read of one folder as truncated too, so the tree cannot be completed.
  readonly truncatesFolders?: boolean;
}

export interface StubRequest {
  readonly method: string;
  readonly path: string;
}

export const stubMainRef = 'heads/main';

export function createStubGitHubState(botLogin: string, pageLimit: number) {
  const blobs = new Map<string, Buffer>();
  const trees = new Map<string, StubTree>();
  const commits = new Map<string, StubCommit>();
  const repos = new Map<string, StubRepo>();
  const tokens = new Map<string, StubToken>();

  const requests: StubRequest[] = [];

  const writeBlob = (content: Buffer): string => {
    // git itself names the blob, so the stub shares no hashing code with the run under test.
    const hashed = Bun.spawnSync(['git', 'hash-object', '--stdin'], { stdin: content });
    const sha = hashed.stdout.toString().trim();

    blobs.set(sha, content);

    return sha;
  };

  const writeTree = (tree: StubTree): string => {
    const text = JSON.stringify([...tree].toSorted(([left], [right]) => left.localeCompare(right)));
    const sha = createHash('sha1').update(`tree ${text}`).digest('hex');

    trees.set(sha, tree);

    return sha;
  };

  const writeCommit = (commit: StubCommit): string => {
    const text = JSON.stringify(commit);
    const sha = createHash('sha1').update(`commit ${text} ${commits.size}`).digest('hex');

    commits.set(sha, commit);

    return sha;
  };

  const writeEntry = (spec: StubFileSpec): StubTreeEntry => {
    if (typeof spec === 'string') {
      return { sha: writeBlob(Buffer.from(spec)), mode: '100644' };
    }

    if ('symlink' in spec) {
      return { sha: writeBlob(Buffer.from(spec.symlink)), mode: '120000' };
    }

    return { sha: writeBlob(Buffer.from(spec.text)), mode: spec.mode };
  };

  const readRepo = (name: string): StubRepo => {
    const repo = repos.get(name);

    if (repo === undefined) {
      throw new Error(`the stub has no repo ${name}`);
    }

    return repo;
  };

  const collectReachable = (head: string): Set<string> => {
    const seen = new Set<string>();

    const waiting = [head];

    for (let next = waiting.pop(); next !== undefined; next = waiting.pop()) {
      if (!seen.has(next)) {
        seen.add(next);
        waiting.push(...(commits.get(next)?.parents ?? []));
      }
    }

    return seen;
  };

  return {
    blobs,
    trees,
    commits,
    repos,
    tokens,
    requests,
    botLogin,
    pageLimit,
    writeBlob,
    writeTree,
    writeCommit,
    writeEntry,
    readRepo,
    collectReachable,
  };
}

export type StubGitHubState = ReturnType<typeof createStubGitHubState>;
