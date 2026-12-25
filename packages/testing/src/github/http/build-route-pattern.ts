const segments = {
  '': '/(?<name>[^/]+)',
  '+': '/(?<name>.+)',
  '*': '(?:/(?<name>.*))?',
} as const;

// A pattern that matches the path of a route, with a named group per parameter.
export function buildRoutePattern(path: string): RegExp {
  // A dot in a path, as in legacy.tar.gz, is only a dot.
  const literal = path.replaceAll('.', String.raw`\.`);

  const source = literal.replaceAll(
    /\/\{(?<name>\w+)(?<kind>[+*]?)\}/gu,
    (_match, name: string, kind: keyof typeof segments) => segments[kind].replace('name', name),
  );

  return new RegExp(`^${source}$`, 'u');
}
