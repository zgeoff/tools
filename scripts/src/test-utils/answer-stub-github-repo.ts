import type { JsonBodyType } from 'msw';
import { HttpResponse } from 'msw';
import { z } from 'zod';
import type {
  StubGitHubState,
  StubPullRequest,
  StubTreeEntry,
} from './create-stub-github-state.ts';
import { paginateStubList } from './paginate-stub-list.ts';

export interface StubRepoCall {
  readonly method: string;

  // The path after /repos/owner/name, empty for the repo itself.
  readonly rest: string;
  readonly url: URL;
  readonly text: string;
}

const blobBody = z.object({ content: z.string() });
const treeEntry = z.object({ path: z.string(), mode: z.string(), sha: z.string().nullable() });
const treeBody = z.object({ base_tree: z.string(), tree: z.array(treeEntry) });

const commitBody = z.object({
  message: z.string(),
  tree: z.string(),
  parents: z.array(z.string()),
});

const refBody = z.object({ ref: z.string(), sha: z.string() });

const pullBody = z.object({
  title: z.string(),
  body: z.string(),
  head: z.string(),
  base: z.string(),
});

const pullEditBody = z.object({
  title: z.string().optional(),
  body: z.string().optional(),
  state: z.enum(['open', 'closed']).optional(),
});

const gitPath = {
  ref: /^\/git\/ref\/(?<name>.+)$/u,
  commit: /^\/git\/commits\/(?<sha>.+)$/u,
  tree: /^\/git\/trees\/(?<sha>.+)$/u,
  blob: /^\/git\/blobs\/(?<sha>.+)$/u,
  compare: /^\/compare\/(?<base>.+)\.\.\.(?<head>.+)$/u,
  pull: /^\/pulls\/(?<number>\d+)$/u,
};

export function json(body: JsonBodyType, status = 200): Response {
  return HttpResponse.json(body, { status });
}

export function answerStubGitHubRepo(
  state: StubGitHubState,
  name: string,
  call: Readonly<StubRepoCall>,
): Response {
  const repo = state.readRepo(name);
  const rest = call.rest;
  const isGet = call.method === 'GET';

  if (isGet && rest === '') {
    return json({ node_id: `R_${name}`, default_branch: 'main' });
  }

  const ref = gitPath.ref.exec(rest)?.groups?.['name'];

  if (isGet && ref !== undefined) {
    const sha = repo.refs.get(ref);

    return sha === undefined ? notFound() : json({ ref: `refs/${ref}`, object: { sha } });
  }

  const commit = gitPath.commit.exec(rest)?.groups?.['sha'];

  if (isGet && commit !== undefined) {
    const found = state.commits.get(commit);

    return found === undefined ? notFound() : json({ sha: commit, tree: { sha: found.tree } });
  }

  const tree = gitPath.tree.exec(rest)?.groups?.['sha'];

  if (isGet && tree !== undefined) {
    const isRecursive = call.url.searchParams.get('recursive') === '1';

    return json(
      listTree(state, {
        isTruncated: repo.isTruncated,
        isFolderTruncated: repo.isFolderTruncated,
        tree,
        isRecursive,
      }),
    );
  }

  const blob = gitPath.blob.exec(rest)?.groups?.['sha'];

  if (isGet && blob !== undefined) {
    const found = state.blobs.get(blob);

    return found === undefined
      ? notFound()
      : json({ content: found.toString('base64'), encoding: 'base64' });
  }

  if (call.method === 'POST' && rest.startsWith('/git/')) {
    return answerGitWrite(state, name, call);
  }

  const compare = gitPath.compare.exec(rest)?.groups;

  if (isGet && compare !== undefined) {
    const compared = compareBranches(state, name, compare['base'] ?? '', compare['head'] ?? '');

    return json({ commits: paginateStubList(call.url, state.pageLimit, compared) });
  }

  return answerPulls(state, name, call);
}

function notFound(): Response {
  return json({ message: 'Not Found' }, 404);
}

interface TreeListing {
  readonly isTruncated: boolean;
  readonly isFolderTruncated: boolean;
  readonly tree: string;
  readonly isRecursive: boolean;
}

function listTree(state: StubGitHubState, listing: Readonly<TreeListing>) {
  const entries = [...(state.trees.get(listing.tree) ?? new Map<string, StubTreeEntry>())].toSorted(
    ([left], [right]) => left.localeCompare(right),
  );

  if (listing.isRecursive) {
    const listed = listing.isTruncated ? entries.slice(0, 1) : entries;

    return { truncated: listing.isTruncated, tree: listed.map((entry) => toBlobEntry(entry)) };
  }

  const folders = new Map<string, Map<string, StubTreeEntry>>();

  const files: (readonly [string, StubTreeEntry])[] = [];

  for (const [path, entry] of entries) {
    const [first = '', ...rest] = path.split('/');

    if (rest.length === 0) {
      files.push([first, entry]);
    } else {
      const folder = folders.get(first) ?? new Map<string, StubTreeEntry>();

      folder.set(rest.join('/'), entry);
      folders.set(first, folder);
    }
  }

  const subtrees = [...folders].map(([path, folder]) => ({
    path,
    mode: '040000',
    type: 'tree',
    sha: state.writeTree(folder),
  }));

  return {
    truncated: listing.isFolderTruncated,
    tree: [...files.map((file) => toBlobEntry(file)), ...subtrees],
  };
}

function toBlobEntry(entry: readonly [string, StubTreeEntry]) {
  return { path: entry[0], mode: entry[1].mode, type: 'blob', sha: entry[1].sha };
}

function compareBranches(state: StubGitHubState, name: string, base: string, head: string) {
  const repo = state.readRepo(name);
  const known = state.collectReachable(repo.refs.get(`heads/${base}`) ?? '');
  const reached = state.collectReachable(repo.refs.get(`heads/${head}`) ?? '');
  const unique = [...reached].filter((sha) => !known.has(sha)).toReversed();

  return unique.map((sha) => {
    const commit = state.commits.get(sha);
    const login = { login: commit?.login ?? '' };

    return {
      sha,
      author: login,
      committer: login,
      commit: { verification: { verified: commit?.isVerified === true } },
    };
  });
}

function answerGitWrite(
  state: StubGitHubState,
  name: string,
  call: Readonly<StubRepoCall>,
): Response {
  const repo = state.readRepo(name);
  const body: unknown = JSON.parse(call.text);

  if (call.rest === '/git/blobs') {
    const content = Buffer.from(blobBody.parse(body).content, 'base64');

    return json({ sha: state.writeBlob(content) }, 201);
  }

  if (call.rest === '/git/trees') {
    const parsed = treeBody.parse(body);

    const next = new Map(state.trees.get(parsed.base_tree));

    for (const entry of parsed.tree) {
      if (entry.sha === null) {
        next.delete(entry.path);
      } else {
        next.set(entry.path, { sha: entry.sha, mode: entry.mode });
      }
    }

    return json({ sha: state.writeTree(next) }, 201);
  }

  if (call.rest === '/git/commits') {
    const parsed = commitBody.parse(body);

    const sha = state.writeCommit({
      tree: parsed.tree,
      parents: parsed.parents,
      login: state.botLogin,
      message: parsed.message,
      isVerified: true,
    });

    return json({ sha }, 201);
  }

  const parsed = refBody.parse(body);
  const created = parsed.ref.replace('refs/', '');

  if (repo.refs.has(created)) {
    return json({ message: 'Reference already exists' }, 422);
  }

  repo.refs.set(created, parsed.sha);

  return json({ ref: parsed.ref }, 201);
}

function renderPull(state: StubGitHubState, pull: StubPullRequest) {
  return {
    number: pull.number,
    node_id: pull.nodeID,
    base: { ref: pull.base },
    title: pull.title,
    body: pull.body,
    auto_merge: pull.autoMergeHead === null ? null : { enabled_by: { login: state.botLogin } },
  };
}

function answerPulls(state: StubGitHubState, name: string, call: Readonly<StubRepoCall>): Response {
  const repo = state.readRepo(name);

  if (call.method === 'GET' && call.rest === '/pulls') {
    const [, head] = (call.url.searchParams.get('head') ?? '').split(':');
    const open = repo.pulls.filter((pull) => pull.state === 'open' && pull.head === head);

    return json(open.map((pull) => renderPull(state, pull)));
  }

  if (call.method === 'POST' && call.rest === '/pulls') {
    const parsed = pullBody.parse(JSON.parse(call.text));
    const number = repo.pulls.length + 1;

    const pull: StubPullRequest = {
      number,
      nodeID: `PR_${name}_${number}`,
      head: parsed.head,
      base: parsed.base,
      title: parsed.title,
      body: parsed.body,
      state: 'open',
      autoMergeHead: null,
    };

    repo.pulls.push(pull);

    return json(renderPull(state, pull), 201);
  }

  const number = gitPath.pull.exec(call.rest)?.groups?.['number'];
  const pull = repo.pulls.find((candidate) => candidate.number === Number(number));

  if (call.method === 'PATCH' && pull !== undefined) {
    const parsed = pullEditBody.parse(JSON.parse(call.text));

    pull.title = parsed.title ?? pull.title;
    pull.body = parsed.body ?? pull.body;
    pull.state = parsed.state ?? pull.state;

    return json(renderPull(state, pull));
  }

  return notFound();
}
