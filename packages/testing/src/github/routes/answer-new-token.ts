import type { components } from '@octokit/openapi-types';
import { z } from 'zod';
import { answerError } from '../http/answer-error.ts';
import { answerJSON } from '../http/answer-json.ts';
import { answerNotFound } from '../http/answer-not-found.ts';
import { parseBody } from '../http/parse-body.ts';
import { collectInstallationRepos } from '../http/pick-caller.ts';
import type { AppCall } from '../http/types.ts';
import { renderRepo } from '../render/render-repo.ts';
import { createID } from '../state/create-id.ts';
import { formatTimestamp } from '../state/format-timestamp.ts';
import { isSameName } from '../state/is-same-name.ts';
import type { FakeState } from '../state/types.ts';
import type { FakePermissions, InstallationRecord } from '../types.ts';

const bodySchema = z.object({
  repositories: z.array(z.string()).optional(),
  repository_ids: z.array(z.number()).optional(),
  permissions: z.record(z.string(), z.enum(['read', 'write', 'admin'])).optional(),
});

const tokenLifetimeMs = 3_600_000;

export function answerNewToken(call: AppCall): Response {
  const installation = call.state.installations.get(Number(call.params['id']));

  if (installation === undefined || installation.appID !== call.app.id) {
    return answerNotFound();
  }

  const body = parseBody(bodySchema, call.body);

  if (!body.isValid) {
    return body.refusal;
  }

  const repositories = body.data.repositories;
  const ids = body.data.repository_ids;
  const permissions = body.data.permissions;
  const isNarrowed = repositories !== undefined || ids !== undefined;

  const installed = collectInstallationRepos(call.state, installation).flatMap(
    (name) => call.state.repos.get(name) ?? [],
  );

  const named = installed.filter(
    (repo) =>
      repositories?.some((name) => isSameName(name, repo.fullName.split('/')[1] ?? '')) === true ||
      ids?.includes(repo.id) === true,
  );

  const wanted = (repositories?.length ?? 0) + (ids?.length ?? 0);

  if (isNarrowed && named.length < wanted) {
    return answerError(
      422,
      'There is at least one repository that does not exist or is not accessible to the parent installation.',
    );
  }

  if (permissions !== undefined && !isWithin(permissions, installation.permissions)) {
    return answerError(422, 'The permissions requested are not granted to this installation.');
  }

  const token = createInstallationToken(call, installation);
  const expiresAt = formatTimestamp(call.state.settings.now() + tokenLifetimeMs);
  const repos = isNarrowed ? named : installed;

  call.state.tokens.set(token, {
    token,
    installationID: installation.id,
    expiresAt,
    ...(isNarrowed && { repos: named.map((repo) => repo.fullName) }),
    ...(permissions !== undefined && { permissions }),
  });

  const isSelected = isNarrowed || installation.repos !== 'all';

  const answer: components['schemas']['installation-token'] = {
    token,
    expires_at: expiresAt,
    permissions: { ...(permissions ?? installation.permissions) },
    repository_selection: isSelected ? 'selected' : 'all',
    ...(isSelected && { repositories: repos.map((repo) => renderRepo(call, repo)) }),
  };

  return answerJSON(answer, 201);
}

const levels = { read: 1, write: 2, admin: 3 } as const;

function isWithin(wanted: FakePermissions, granted: FakePermissions): boolean {
  return Object.entries(wanted).every(([name, level]) => {
    const held = granted[name] ?? (name === 'metadata' ? 'read' : undefined);

    return held !== undefined && levels[level] <= levels[held];
  });
}

// The installation's next seeded string, or the next counted one.
function createInstallationToken(call: AppCall, installation: InstallationRecord): string {
  const [seeded, ...rest] = installation.tokens;

  if (seeded === undefined) {
    return createCountedToken(call.state);
  }

  call.state.installations.set(installation.id, { ...installation, tokens: rest });

  return seeded;
}

// Skips a string that a token holds already, or that an installation is still to hand out.
function createCountedToken(state: FakeState): string {
  const seeded = new Set([...state.installations.values()].flatMap((each) => each.tokens));

  let token = `ghs_${createID(state, 'token')}`;

  while (state.tokens.has(token) || seeded.has(token)) {
    token = `ghs_${createID(state, 'token')}`;
  }

  return token;
}
