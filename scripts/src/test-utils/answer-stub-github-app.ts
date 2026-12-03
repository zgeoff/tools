import { createVerify } from 'node:crypto';
import { z } from 'zod';
import { answerStubGitHubRepo, json } from './answer-stub-github-repo.ts';
import { collectStubRequiredPermissions } from './collect-stub-required-permissions.ts';
import type { StubGitHubState, StubToken } from './create-stub-github-state.ts';
import { paginateStubList } from './paginate-stub-list.ts';

export interface StubAppCall {
  readonly method: string;
  readonly path: string;
  readonly url: URL;
  readonly text: string;
}

export interface StubApp {
  // The App's client ID and slug, and the public half of its key.
  readonly clientID: string;
  readonly slug: string;
  readonly publicKey: string;
}

const tokenBody = z.object({
  repositories: z.array(z.string()).optional(),
  permissions: z.record(z.string(), z.string()).optional(),
});

const refUpdate = z.object({ name: z.string(), beforeOid: z.string(), afterOid: z.string() });
const refsInput = z.object({ repositoryId: z.string(), refUpdates: z.array(refUpdate) });

const graphQLBody = z.object({
  query: z.string(),
  variables: z.object({
    id: z.string().optional(),
    head: z.string().optional(),
    input: refsInput.optional(),
  }),
});

const zeroOid = '0000000000000000000000000000000000000000';
const repoPath = /^\/repos\/(?<name>[^/]+\/[^/]+)(?<rest>\/.*)?$/u;
const installationPath = /^\/repos\/(?<name>[^/]+\/[^/]+)\/installation$/u;
const accessTokenPath = /^\/app\/installations\/(?<id>\d+)\/access_tokens$/u;

export function isValidAppJWT(app: Readonly<StubApp>, token: string): boolean {
  const [header = '', payload = '', signature = ''] = token.split('.');

  const claims = z
    .object({ iss: z.string() })
    .safeParse(JSON.parse(Buffer.from(payload, 'base64url').toString()));

  if (!claims.success || claims.data.iss !== app.clientID) {
    return false;
  }

  return createVerify('RSA-SHA256')
    .update(`${header}.${payload}`)
    .verify(app.publicKey, Buffer.from(signature, 'base64url'));
}

// The App endpoints answer a request signed with the App key.
export function answerStubGitHubApp(
  state: StubGitHubState,
  app: Readonly<StubApp>,
  call: Readonly<StubAppCall>,
): Response {
  if (call.path === '/app') {
    return json({ slug: app.slug });
  }

  const installation = installationPath.exec(call.path)?.groups?.['name'] ?? '';

  if (installation !== '') {
    const repo = state.repos.get(installation);

    return repo === undefined
      ? json({ message: 'Not Found' }, 404)
      : json({ id: repo.installation });
  }

  if (call.path === '/app/installations') {
    const ids = [...new Set([...state.repos.values()].map((repo) => repo.installation))];

    return json(
      paginateStubList(
        call.url,
        state.pageLimit,
        ids.toSorted((left, right) => left - right).map((id) => ({ id })),
      ),
    );
  }

  const minting = accessTokenPath.exec(call.path)?.groups?.['id'];

  if (call.method === 'POST' && minting !== undefined) {
    const body = tokenBody.parse(JSON.parse(call.text));
    const names = body.repositories ?? [];
    const installationID = Number(minting);

    const scope =
      [...state.repos]
        .filter(([, repo]) => repo.installation === installationID)
        .find(([full]) => full.endsWith(`/${names[0] ?? ''}`))?.[0] ?? '';

    const token = `ghs_${state.tokens.size + 1}`;

    state.tokens.set(token, {
      scope,
      installation: installationID,
      permissions: body.permissions ?? {},
    });

    return json({ token, expires_at: '2099-01-01T00:00:00Z' }, 201);
  }

  return json({ message: 'Not Found' }, 404);
}

// An installation token reaches only the repo it was minted for.
export function answerStubGitHubInstallation(
  state: StubGitHubState,
  token: Readonly<StubToken>,
  call: Readonly<StubAppCall>,
): Response {
  if (call.path === '/graphql') {
    return answerGraphQL(state, token, call.text);
  }

  if (call.path === '/installation/repositories') {
    const owned = [...state.repos].filter(([, repo]) => repo.installation === token.installation);

    const repositories = owned.map(([name, repo]) => ({
      full_name: name,
      archived: repo.isArchived,
    }));

    return json({ repositories: paginateStubList(call.url, state.pageLimit, repositories) });
  }

  const matched = repoPath.exec(call.path)?.groups;
  const name = matched?.['name'] ?? '';

  if (!state.repos.has(name) || token.scope !== name) {
    return json({ message: 'Not Found' }, 404);
  }

  const missing = collectStubRequiredPermissions({
    method: call.method,
    target: matched?.['rest'] ?? '',
    text: call.text,
  }).find((permission) => token.permissions[permission] !== 'write');

  if (missing !== undefined) {
    return json({ message: `Resource not accessible by integration: ${missing} write` }, 403);
  }

  return answerStubGitHubRepo(state, name, {
    method: call.method,
    rest: matched?.['rest'] ?? '',
    url: call.url,
    text: call.text,
  });
}

function answerGraphQL(state: StubGitHubState, token: Readonly<StubToken>, text: string): Response {
  const parsed = graphQLBody.parse(JSON.parse(text));
  const variables = parsed.variables;

  const missing = collectStubRequiredPermissions({
    method: 'POST',
    target: parsed.query,
    text,
  }).find((permission) => token.permissions[permission] !== 'write');

  if (missing !== undefined) {
    return json({
      errors: [{ message: `Resource not accessible by integration: ${missing} write` }],
    });
  }

  if (parsed.query.includes('updateRefs')) {
    return answerUpdateRefs(state, token.scope, variables.input);
  }

  const pulls = [...state.repos]
    .filter(([name]) => name === token.scope)
    .flatMap(([, repo]) =>
      repo.pulls.filter((pull) => pull.nodeID === variables.id).map((pull) => ({ repo, pull })),
    );

  const [found] = pulls;

  if (found === undefined) {
    return json({ errors: [{ message: 'no such pull request' }] });
  }

  if (parsed.query.includes('disablePullRequestAutoMerge')) {
    found.pull.autoMergeHead = null;

    return json({ data: {} });
  }

  if (!parsed.query.includes('mergeMethod: SQUASH')) {
    return json({ errors: [{ message: 'only squash merges are allowed' }] });
  }

  const head = found.repo.refs.get(`heads/${found.pull.head}`) ?? null;

  if (variables.head !== head) {
    return json({
      errors: [{ message: 'Head branch was modified. Review and try the merge again.' }],
    });
  }

  found.pull.autoMergeHead = head;

  return json({ data: {} });
}

function answerUpdateRefs(
  state: StubGitHubState,
  scope: string,
  input: z.output<typeof refsInput> | undefined,
): Response {
  const update = input?.refUpdates[0];

  const name = [...state.repos.keys()].find(
    (candidate) => `R_${candidate}` === input?.repositoryId,
  );

  if (update === undefined || name === undefined || name !== scope) {
    return json({ errors: [{ message: 'bad updateRefs input' }] });
  }

  const refs = state.readRepo(name).refs;
  const ref = update.name.replace('refs/', '');

  if (refs.get(ref) !== update.beforeOid) {
    return json({ errors: [{ message: `${update.name} is not at ${update.beforeOid}` }] });
  }

  if (update.afterOid === zeroOid) {
    // GitHub closes the pull requests of a branch that goes.
    refs.delete(ref);

    for (const pull of state.readRepo(name).pulls.filter((open) => `heads/${open.head}` === ref)) {
      pull.state = 'closed';
    }
  } else {
    refs.set(ref, update.afterOid);
  }

  return json({ data: { updateRefs: { clientMutationId: null } } });
}
