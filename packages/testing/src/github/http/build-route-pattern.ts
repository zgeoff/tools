const segments = {
  '': '/(?<name>[^/]+)',
  '+': '/(?<name>.+)',
  '*': '(?:/(?<name>.*))?',
} as const;

// A pattern that matches the path of a route, with a named group per parameter.
export function buildRoutePattern(path: string): RegExp {
  const source = path.replaceAll(
    /\/\{(?<name>\w+)(?<kind>[+*]?)\}/gu,
    (_match, name: string, kind: keyof typeof segments) => segments[kind].replace('name', name),
  );

  return new RegExp(`^${source}$`, 'u');
}
