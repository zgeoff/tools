import { parseCIPlan } from './parse-ci-plan.ts';

export interface CIPlanOutput {
  readonly exitCode: number;
  readonly lines: readonly string[];
}

export function buildCIPlanOutput(
  settingsText: string | undefined,
  packageText: string | undefined,
): CIPlanOutput {
  const packageScripts = parsePackageScripts(packageText);

  if (packageScripts.kind === 'invalid') {
    return buildErrorOutput([packageScripts.message]);
  }

  const outcome = parseCIPlan({ settingsText, packageScripts: packageScripts.scripts });

  if (outcome.kind === 'invalid') {
    return buildErrorOutput(outcome.errors);
  }

  return { exitCode: 0, lines: [JSON.stringify(outcome.plan)] };
}

type PackageScripts =
  | { readonly kind: 'read'; readonly scripts: Readonly<Record<string, string>> | undefined }
  | { readonly kind: 'invalid'; readonly message: string };

function parsePackageScripts(packageText: string | undefined): PackageScripts {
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

function buildErrorOutput(messages: readonly string[]): CIPlanOutput {
  return { exitCode: 1, lines: messages.map((message) => `::error::${escapeData(message)}`) };
}

// A runner reads each line of stdout as a workflow command, so a newline in a message would start
// a second command.
function escapeData(message: string): string {
  return message.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
}
