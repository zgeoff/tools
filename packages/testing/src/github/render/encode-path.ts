// A file path, branch or ref as part of a URL: each segment is encoded, and the slashes stay.
export function encodePath(path: string): string {
  return path
    .split('/')
    .map((segment) => encodeURIComponent(segment).replaceAll('%3A', ':').replaceAll('%40', '@'))
    .join('/');
}
