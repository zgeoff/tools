import type { RepoCall } from '../http/types.ts';
import { toNodeID } from './to-node-id.ts';

export function renderLabel(call: RepoCall, repo: string, name: string) {
  return {
    id: 0,
    node_id: toNodeID('Label', name),
    url: `${call.apiBase}/repos/${repo}/labels/${encodeURIComponent(name)}`,
    name,
    description: '',
    color: 'ededed',
    default: false,
  };
}
