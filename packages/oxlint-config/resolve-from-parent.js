import nodeModule from 'node:module';
import { fileURLToPath } from 'node:url';

const marker = 'zgeoff-resolve-from-parent:';

// Node's import.meta.resolve ignores its parent URL without --experimental-import-meta-resolve, so
// under Node a resolve hook, held only for this one call, swaps in the parent. Bun honours the
// parent URL and has no registerHooks.
export default function resolveFromParent(specifier, parentUrl) {
  if (nodeModule.registerHooks === undefined) {
    return fileURLToPath(import.meta.resolve(specifier, parentUrl));
  }

  const hooks = nodeModule.registerHooks({
    resolve: (requested, context, nextResolve) =>
      requested === marker + specifier
        ? nextResolve(specifier, { ...context, parentURL: parentUrl })
        : nextResolve(requested, context),
  });

  try {
    return fileURLToPath(import.meta.resolve(marker + specifier));
  } finally {
    hooks.deregister();
  }
}
