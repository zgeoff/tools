// Joins an entry of a config or a script to the folder it resolves against, and keeps each `..`
// where it stands, since a link on the way changes what it means. An absolute entry stays absolute.
// A `.` or an empty segment goes, except at the end, where it still demands a folder.
export function joinRawPath(folder: string, entry: string): string {
  if (entry.startsWith('/')) {
    return entry;
  }

  const segments = entry
    .split('/')
    .filter(
      (segment, index, all) => index === all.length - 1 || (segment !== '' && segment !== '.'),
    );

  return folder === '.' || folder === '' ? segments.join('/') : `${folder}/${segments.join('/')}`;
}
