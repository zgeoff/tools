type PackageScripts =
  | { readonly kind: 'read'; readonly scripts: Readonly<Record<string, string>> | undefined }
  | { readonly kind: 'invalid'; readonly message: string };

export function parsePackageScripts(packageText: string | undefined): PackageScripts {
  if (packageText === undefined) {
    return { kind: 'read', scripts: undefined };
  }

  let packageJSON: unknown;

  try {
    packageJSON = JSON.parse(packageText);
  } catch {
    return { kind: 'invalid', message: 'package.json is not valid JSON; fix the syntax.' };
  }

  if (typeof packageJSON !== 'object' || packageJSON === null || !('scripts' in packageJSON)) {
    return { kind: 'read', scripts: {} };
  }

  const scripts = packageJSON.scripts;

  if (typeof scripts !== 'object' || scripts === null) {
    return { kind: 'read', scripts: {} };
  }

  return {
    kind: 'read',
    scripts: Object.fromEntries(
      Object.entries(scripts).filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string',
      ),
    ),
  };
}
