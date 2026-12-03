import { http } from 'msw';
import {
  answerStubGitHubApp,
  answerStubGitHubInstallation,
  isValidAppJWT,
} from './answer-stub-github-app.ts';
import type { StubApp } from './answer-stub-github-app.ts';
import { json } from './answer-stub-github-repo.ts';
import type { StubRepoOptions, StubRequest, StubTreeEntry } from './create-stub-github-state.ts';
import { createStubGitHubState, stubMainRef } from './create-stub-github-state.ts';
import { network } from './mocks/network.ts';

export interface HandPush {
  readonly branch: string;

  // Each path's new text, or null to delete it.
  readonly files: Readonly<Record<string, string | null>>;

  // Commits under the App's bot login with no signature, as a person can with the bot's email.
  readonly asBot?: boolean;

  // Signs the commit, as GitHub signs the commits the App writes through the API. With asBot, the
  // commit reads as the App's own.
  readonly isSigned?: boolean;
}

export interface StubPullOptions {
  readonly head: string;
  readonly base: string;
}

export interface StubGitHubOptions {
  // The most items one page of a list holds, below the 100 a caller asks for.
  readonly pageLimit?: number;
}

// A small GitHub in memory that answers the REST and GraphQL calls the central sync makes, as
// GitHub does: the App endpoints take a JWT signed with the App key, and a repo endpoint takes an
// installation token minted for that repo.
export function createStubGitHub(
  app: Readonly<StubApp>,
  options: Readonly<StubGitHubOptions> = {},
) {
  const state = createStubGitHubState(`${app.slug}[bot]`, options.pageLimit ?? 100);

  const readTree = (name: string, ref: string) => {
    const head = state.readRepo(name).refs.get(ref) ?? '';

    return state.trees.get(state.commits.get(head)?.tree ?? '') ?? new Map<string, StubTreeEntry>();
  };

  const addRepo = (name: string, repoOptions: Readonly<StubRepoOptions>): void => {
    const entries = Object.entries(repoOptions.files).map(
      ([path, spec]) => [path, state.writeEntry(spec)] as const,
    );

    const tree = state.writeTree(new Map(entries));

    const head = state.writeCommit({
      tree,
      parents: [],
      login: 'owner',
      message: 'initial',
      isVerified: true,
    });

    state.repos.set(name, {
      installation: repoOptions.installation ?? 1,
      isArchived: repoOptions.isArchived === true,
      isTruncated: repoOptions.truncatesTrees === true,
      isFolderTruncated: repoOptions.truncatesFolders === true,
      refs: new Map([[stubMainRef, head]]),
      pulls: [],
    });
  };

  // Commits as a person, as a hand push does, creating the branch from main when it is new.
  const pushByHand = (name: string, push: Readonly<HandPush>): string => {
    const repo = state.readRepo(name);
    const ref = `heads/${push.branch}`;
    const parent = repo.refs.get(ref) ?? repo.refs.get(stubMainRef) ?? '';

    const next = new Map(state.trees.get(state.commits.get(parent)?.tree ?? ''));

    for (const [path, text] of Object.entries(push.files)) {
      if (text === null) {
        next.delete(path);
      } else {
        next.set(path, state.writeEntry(text));
      }
    }

    const tree = state.writeTree(next);

    const head = state.writeCommit({
      tree,
      parents: [parent],
      login: push.asBot === true ? state.botLogin : 'someone',
      message: 'by hand',
      isVerified: push.isSigned === true,
    });

    repo.refs.set(ref, head);

    return head;
  };

  // Points a new branch at main, with no commit of its own.
  const createBranch = (name: string, branch: string): void => {
    const repo = state.readRepo(name);

    repo.refs.set(`heads/${branch}`, repo.refs.get(stubMainRef) ?? '');
  };

  // Turns auto-merge off on a pull request, as a reviewer does.
  const turnOffAutoMerge = (name: string, number: number): void => {
    const pull = state.readRepo(name).pulls.find((candidate) => candidate.number === number);

    if (pull !== undefined) {
      pull.autoMergeHead = null;
    }
  };

  // Rewrites the title and body of a pull request, as a person does.
  const editPullRequestText = (
    name: string,
    number: number,
    text: Readonly<{ title: string; body: string }>,
  ): void => {
    const pull = state.readRepo(name).pulls.find((candidate) => candidate.number === number);

    if (pull !== undefined) {
      pull.title = text.title;
      pull.body = text.body;
    }
  };

  // Opens a pull request of the branch, as a person does, against any base.
  const openPullRequest = (name: string, pull: Readonly<StubPullOptions>): void => {
    const repo = state.readRepo(name);
    const number = repo.pulls.length + 1;

    repo.pulls.push({
      number,
      nodeID: `PR_${name}_${number}`,
      head: pull.head,
      base: pull.base,
      title: 'by hand',
      body: '',
      state: 'open',
      autoMergeHead: null,
    });
  };

  const readFiles = (name: string, ref: string): Record<string, string> => {
    const entries = [...readTree(name, ref)].map(([path, entry]) => {
      const text = state.blobs.get(entry.sha)?.toString('utf8') ?? '';

      return [path, text] as const;
    });

    return Object.fromEntries(entries);
  };

  // The messages of the commits that a branch holds beyond main, oldest first.
  const readMessages = (name: string, branch: string): string[] => {
    const repo = state.readRepo(name);
    const onMain = state.collectReachable(repo.refs.get(stubMainRef) ?? '');
    const reached = state.collectReachable(repo.refs.get(`heads/${branch}`) ?? '');
    const unique = [...reached].filter((sha) => !onMain.has(sha)).toReversed();

    return unique.map((sha) => state.commits.get(sha)?.message ?? '');
  };

  const listeners: ((request: StubRequest) => void)[] = [];

  // Lands the branch tree on main as one commit, as a squash merge does, and leaves the pull request.
  const mergeBranch = (name: string, branch: string): void => {
    const repo = state.readRepo(name);
    const head = repo.refs.get(`heads/${branch}`) ?? '';
    const tree = state.commits.get(head)?.tree ?? '';
    const parent = repo.refs.get(stubMainRef) ?? '';

    const merged = state.writeCommit({
      tree,
      parents: [parent],
      login: 'someone',
      message: 'squash',
      isVerified: true,
    });

    repo.refs.set(stubMainRef, merged);
  };

  const answer = async (request: Request): Promise<Response> => {
    const url = new URL(request.url);

    const text = await request.text();

    const bearer = (request.headers.get('authorization') ?? '').replace('Bearer ', '');

    const call = {
      method: request.method,
      path: url.pathname,
      url,
      text: text === '' ? 'null' : text,
    };

    const seen = { method: call.method, path: `${url.pathname}${url.search}` };

    state.requests.push(seen);

    for (const listener of listeners) {
      listener(seen);
    }

    if (bearer.split('.').length === 3 && isValidAppJWT(app, bearer)) {
      return answerStubGitHubApp(state, app, call);
    }

    const token = state.tokens.get(bearer);

    return token === undefined
      ? json({ message: 'Bad credentials' }, 401)
      : answerStubGitHubInstallation(state, token, call);
  };

  network.use(http.all('https://api.github.com/*', (info) => answer(info.request)));

  return {
    addRepo,
    openPullRequest,
    createBranch,
    turnOffAutoMerge,
    editPullRequestText,
    pushByHand,
    mergeBranch,
    readFiles,
    readMessages,
    readMode: (name: string, ref: string, path: string) => readTree(name, ref).get(path)?.mode,
    readBlobSha: (name: string, ref: string, path: string) => readTree(name, ref).get(path)?.sha,
    readPulls: (name: string) => state.readRepo(name).pulls.map((pull) => structuredClone(pull)),
    readBranchHead: (name: string, branch: string) =>
      state.readRepo(name).refs.get(`heads/${branch}`),
    probeBranch: (name: string, branch: string) => state.readRepo(name).refs.has(`heads/${branch}`),

    // Calls the listener as each request arrives, before GitHub answers it.
    onRequest: (listener: (request: StubRequest) => void) => {
      listeners.push(listener);
    },
    requests: state.requests,

    // The requests that change something: every one but a read and the minting of a token.
    readWrites: () =>
      state.requests.filter(
        (request) => request.method !== 'GET' && !request.path.endsWith('/access_tokens'),
      ),
  };
}
