import type { components } from '@octokit/openapi-types';
import { answerError } from '../http/answer-error.ts';
import { answerJSON } from '../http/answer-json.ts';
import { answerPage } from '../http/answer-page.ts';
import type { RepoCall, Route } from '../http/types.ts';
import { renderBranch } from '../render/render-branch.ts';
import { renderRepo } from '../render/render-repo.ts';
import { renderUser } from '../render/render-user.ts';
import { buildKey } from '../state/build-key.ts';
import { isSameName } from '../state/is-same-name.ts';

const metadataRead = { name: 'metadata', level: 'read' } as const;
const contentsRead = { name: 'contents', level: 'read' } as const;

const permissionNames = {
  admin: 'admin',
  maintain: 'write',
  write: 'write',
  triage: 'read',
  read: 'read',
  none: 'none',
} as const;

export const repoRoutes: readonly Route[] = [
  {
    method: 'GET',
    path: '/repos/{owner}/{repo}',
    auth: metadataRead,
    answer: (call) => answerJSON(renderRepo(call, call.repo)),
  },
  {
    method: 'GET',
    path: '/repos/{owner}/{repo}/branches/{branch+}',
    auth: contentsRead,
    answer: (call) => {
      const branch = call.state.branches.get(
        buildKey(call.repo.fullName, call.params['branch'] ?? ''),
      );

      return branch === undefined
        ? answerError(404, 'Branch not found')
        : answerJSON(renderBranch(call, branch));
    },
  },
  {
    method: 'GET',
    path: '/repos/{owner}/{repo}/rules/branches/{branch+}',
    auth: metadataRead,
    answer: (call) => {
      const rules = [...call.state.branchRules.values()].filter(
        (rule) => rule.repo === call.repo.fullName && rule.branch === call.params['branch'],
      );

      return answerPage(call, rules, (rule) => {
        const source: components['schemas']['repository-rule-ruleset-info'] = {
          ruleset_source_type: 'Repository',
          ruleset_source: rule.repo,
          ruleset_id: rule.id,
        };

        return { type: rule.type, parameters: rule.parameters, ...source };
      });
    },
  },
  {
    method: 'GET',
    path: '/repos/{owner}/{repo}/collaborators/{login}/permission',
    auth: metadataRead,
    needsToken: true,
    answer: answerCollaboratorPermission,
  },
];

function answerCollaboratorPermission(call: RepoCall): Response {
  const asked = call.params['login'] ?? '';
  const login = [...call.state.users.keys()].find((known) => isSameName(known, asked));

  if (login === undefined) {
    return answerError(404, `${asked} is not a user`);
  }

  const collaborator = call.state.collaborators.get(buildKey(call.repo.fullName, login));

  // Anyone reads a public repo.
  const role = collaborator?.permission ?? (call.repo.private ? 'none' : 'read');

  const answer: components['schemas']['repository-collaborator-permission'] = {
    permission: permissionNames[role],
    role_name: role,
    user: { ...renderUser(call, login), role_name: role },
  };

  return answerJSON(answer);
}
