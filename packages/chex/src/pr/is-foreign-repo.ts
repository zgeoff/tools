// Whether a --repo value names a repo other than the checkout's origin. The value is OWNER/REPO,
// HOST/OWNER/REPO or a URL, and the origin slug is `owner/name` or undefined when the checkout has
// no origin on GitHub, which counts as foreign because its rules and git facts cannot be matched.
export function isForeignRepo(repo: string, originSlug: string | undefined): boolean {
  if (originSlug === undefined) {
    return true;
  }

  const slug = repo
    .trim()
    .replace(/^https?:\/\//u, '')
    .replace(/^github\.com\//u, '')
    .replace(/\.git$/u, '')
    .replace(/\/$/u, '');

  return slug.toLowerCase() !== originSlug.toLowerCase();
}
