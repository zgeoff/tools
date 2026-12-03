// release-please names a release tag `v<semver>` or `<component>-v<semver>`.
export function isReleaseTag(tag: string): boolean {
  return /^(?:[^\s/]+-)?v\d+\.\d+\.\d+$/u.test(tag);
}
