import { isRecord } from '@zgeoff/std';

// The schema at a `$ref` that points into the root, or the root for `#`. Any other reference, such as
// one to an anchor, gives none.
export function findReferenceTarget(
  root: Readonly<Record<string, unknown>>,
  reference: unknown,
): Readonly<Record<string, unknown>> | undefined {
  if (reference === '#') {
    return root;
  }

  if (typeof reference !== 'string' || !reference.startsWith('#/')) {
    return undefined;
  }

  const found = reference
    .split('/')
    .slice(1)
    .map((segment) => segment.replaceAll('~1', '/').replaceAll('~0', '~'))
    .reduce(
      (node: unknown, segment) =>
        isRecord(node) && Object.hasOwn(node, segment) ? node[segment] : undefined,
      root,
    );

  return isRecord(found) ? found : undefined;
}
