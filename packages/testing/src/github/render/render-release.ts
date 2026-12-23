import type { components } from '@octokit/openapi-types';
import type { RepoCall } from '../http/types.ts';
import type { ReleaseRecord } from '../types.ts';
import { renderUser } from './render-user.ts';
import { toNodeID } from './to-node-id.ts';

export function renderRelease(
  call: RepoCall,
  release: ReleaseRecord,
): components['schemas']['release'] {
  const repoURL = `${call.apiBase}/repos/${release.repo}`;
  const url = `${repoURL}/releases/${release.id}`;
  const web = `${call.htmlBase}/${release.repo}`;
  const tag = encodeURIComponent(release.tag);

  return {
    url,
    html_url: `${web}/releases/tag/${tag}`,
    assets_url: `${url}/assets`,
    upload_url: `${url}/assets{?name,label}`,
    tarball_url: `${repoURL}/tarball/${tag}`,
    zipball_url: `${repoURL}/zipball/${tag}`,
    id: release.id,
    node_id: toNodeID('Release', release.id),
    tag_name: release.tag,
    target_commitish: release.targetCommitish,
    name: release.name,
    body: release.body,
    draft: release.draft,
    prerelease: release.prerelease,
    created_at: release.createdAt,
    published_at: release.publishedAt,
    updated_at: release.updatedAt,
    author: renderUser(call, release.author),
    assets: [],
  };
}
