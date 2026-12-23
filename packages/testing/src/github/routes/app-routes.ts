import type { operations } from '@octokit/openapi-types';
import { answerJSON } from '../http/answer-json.ts';
import { answerNotFound } from '../http/answer-not-found.ts';
import { answerPage, pickPage } from '../http/answer-page.ts';
import type { AppCall, Route } from '../http/types.ts';
import { renderInstallation } from '../render/render-installation.ts';
import { renderIntegration } from '../render/render-integration.ts';
import { renderRepo } from '../render/render-repo.ts';
import { findRepo } from '../state/find-repo.ts';
import { isSameName } from '../state/is-same-name.ts';
import type { InstallationRecord } from '../types.ts';
import { answerNewToken } from './answer-new-token.ts';

type InstallationRepos =
  operations['apps/list-repos-accessible-to-installation']['responses'][200]['content']['application/json'];

export const appRoutes: readonly Route[] = [
  {
    method: 'GET',
    path: '/app',
    auth: 'app',
    answer: (call) => answerJSON(renderIntegration(call, call.app)),
  },
  {
    method: 'GET',
    path: '/app/installations',
    auth: 'app',
    answer: (call) =>
      answerPage(call, collectAppInstallations(call), (installation) =>
        renderInstallation(call, installation),
      ),
  },
  {
    method: 'GET',
    path: '/repos/{owner}/{repo}/installation',
    auth: 'app',
    answer: (call) => {
      const repo = findRepo(call.state, `${call.params['owner']}/${call.params['repo']}`);
      const [owner = ''] = repo?.fullName.split('/') ?? [];

      return answerInstallation(
        call,
        (installation) =>
          repo !== undefined &&
          (installation.repos === 'all'
            ? installation.account === owner
            : installation.repos.includes(repo.fullName)),
      );
    },
  },
  {
    method: 'GET',
    path: '/users/{owner}/installation',
    auth: 'app',
    answer: (call) =>
      answerInstallation(
        call,
        (installation) =>
          isSameName(installation.account, call.params['owner'] ?? '') &&
          call.state.users.get(installation.account)?.type !== 'Organization',
      ),
  },
  {
    method: 'GET',
    path: '/orgs/{owner}/installation',
    auth: 'app',
    answer: (call) =>
      answerInstallation(
        call,
        (installation) =>
          isSameName(installation.account, call.params['owner'] ?? '') &&
          call.state.users.get(installation.account)?.type === 'Organization',
      ),
  },
  {
    method: 'POST',
    path: '/app/installations/{id}/access_tokens',
    auth: 'app',
    answer: answerNewToken,
  },
  {
    method: 'GET',
    path: '/installation/repositories',
    auth: 'installation',
    answer: (call) => {
      const repos = [...call.state.repos.values()].filter((repo) =>
        call.token.repos.has(repo.fullName),
      );

      const page = pickPage(call, repos);

      const answer: InstallationRepos = {
        total_count: repos.length,
        repository_selection: call.token.installation.repos === 'all' ? 'all' : 'selected',
        repositories: page.items.map((repo) => renderRepo(call, repo)),
      };

      return answerJSON(answer, 200, page.headers);
    },
  },
];

function collectAppInstallations(call: AppCall): readonly InstallationRecord[] {
  return [...call.state.installations.values()].filter(
    (installation) => installation.appID === call.app.id,
  );
}

function answerInstallation(
  call: AppCall,
  isWanted: (installation: InstallationRecord) => boolean,
): Response {
  const found = collectAppInstallations(call).find((installation) => isWanted(installation));

  return found === undefined ? answerNotFound() : answerJSON(renderInstallation(call, found));
}
