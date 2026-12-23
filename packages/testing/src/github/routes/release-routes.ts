import { answerJSON } from '../http/answer-json.ts';
import { answerNotFound } from '../http/answer-not-found.ts';
import { pickRepoRefusal } from '../http/pick-repo-refusal.ts';
import type { RepoCall, Route } from '../http/types.ts';
import { renderRelease } from '../render/render-release.ts';

const contentsRead = { name: 'contents', level: 'read' } as const;

export const releaseRoutes: readonly Route[] = [
  {
    method: 'GET',
    path: '/repos/{owner}/{repo}/releases/tags/{tag+}',
    auth: contentsRead,
    answer: (call) => {
      // A draft has no published tag to read it by.
      const release = [...call.state.releases.values()].find(
        (candidate) =>
          candidate.repo === call.repo.fullName &&
          candidate.tag === call.params['tag'] &&
          !candidate.draft,
      );

      return release === undefined ? answerNotFound() : answerJSON(renderRelease(call, release));
    },
  },
  {
    method: 'GET',
    path: '/repos/{owner}/{repo}/releases/{id}',
    auth: contentsRead,
    answer: (call) => {
      const release = call.state.releases.get(Number(call.params['id']));

      return release?.repo !== call.repo.fullName || (release.draft && !canWrite(call))
        ? answerNotFound()
        : answerJSON(renderRelease(call, release));
    },
  },
];

// Only a caller who can write the contents sees a draft.
function canWrite(call: RepoCall): boolean {
  const refusal = pickRepoRefusal(call.state, {
    caller: call.caller,
    repo: call.repo,
    permission: { name: 'contents', level: 'write' },
    needsToken: true,
  });

  return refusal === null;
}
