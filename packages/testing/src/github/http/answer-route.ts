import { findRepo } from '../state/find-repo.ts';
import { answerError } from './answer-error.ts';
import { answerNotFound } from './answer-not-found.ts';
import { pickRepoRefusal } from './pick-repo-refusal.ts';
import type { Call, Route } from './types.ts';

// Checks that the caller may use the route, then lets it answer.
export function answerRoute(route: Route, call: Call): Response {
  const caller = call.caller;
  const state = call.state;

  if (route.auth === 'app') {
    const app = caller.kind === 'app' ? state.apps.get(caller.appID) : undefined;

    return app === undefined
      ? answerError(401, 'A JSON web token could not be decoded')
      : route.answer({ ...call, app });
  }

  if (route.auth === 'installation') {
    if (caller.kind === 'anonymous') {
      return answerError(401, 'Requires authentication');
    }

    return caller.kind === 'installation'
      ? route.answer({ ...call, token: caller })
      : answerError(403, 'You must authenticate with an installation access token.');
  }

  const repo = findRepo(state, `${call.params['owner']}/${call.params['repo']}`);

  if (repo === undefined) {
    return caller.kind === 'anonymous' && route.auth.level === 'write'
      ? answerError(401, 'Requires authentication')
      : answerNotFound();
  }

  const token = route.takesArchiveToken === true ? call.url.searchParams.get('token') : null;

  // The link's own token decides, so an old link fails even for a caller that still sends its
  // authorization.
  if (repo.private && token !== null) {
    const link = state.archiveTokens.get(token);
    const isOpen = link?.repo === repo.fullName && state.settings.now() < link.expiresAtMs;

    return isOpen ? route.answer({ ...call, repo }) : answerNotFound();
  }

  const refusal = pickRepoRefusal(state, {
    caller,
    repo,
    permission: route.auth,
    needsToken: route.needsToken ?? false,
  });

  return refusal ?? route.answer({ ...call, repo });
}
