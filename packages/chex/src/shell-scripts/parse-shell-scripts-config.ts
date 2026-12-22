import { isPlainObject } from '../config/is-plain-object.ts';
import { toRepoPath } from '../config/to-repo-path.ts';

export type ParsedShellScriptsConfig =
  | { readonly kind: 'parsed'; readonly allowed: readonly string[] }
  | { readonly kind: 'refused'; readonly reason: string };

// chex has no schema library at run time, so this reads the config field by field. Each allowed
// path comes back in the form git lists it. The check reads no reason past it being there.
export function parseShellScriptsConfig(config: unknown): ParsedShellScriptsConfig {
  if (!isPlainObject(config)) {
    return { kind: 'refused', reason: 'it is no plain object' };
  }

  const allowed = config['allowed'];

  if (!isPlainObject(allowed)) {
    return { kind: 'refused', reason: 'allowed is no plain object of paths and reasons' };
  }

  const paths: string[] = [];

  for (const [written, reason] of Object.entries(allowed)) {
    const path = toRepoPath(written);

    if (path === undefined) {
      return { kind: 'refused', reason: `${JSON.stringify(written)} is no path inside the repo` };
    }

    if (typeof reason !== 'string' || reason.trim() === '') {
      return {
        kind: 'refused',
        reason: `allowed gives no reason for ${JSON.stringify(written)}; say why it must stay a shell script`,
      };
    }

    paths.push(path);
  }

  return { kind: 'parsed', allowed: paths };
}
