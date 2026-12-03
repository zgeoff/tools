import { parseCIPlan } from './parse-ci-plan.ts';
import { parsePackageScripts } from './parse-package-scripts.ts';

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

function buildErrorOutput(messages: readonly string[]): CIPlanOutput {
  return { exitCode: 1, lines: messages.map((message) => `::error::${escapeData(message)}`) };
}

// A runner reads each line of stdout as a workflow command, so a newline in a message would start
// a second command.
function escapeData(message: string): string {
  return message.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
}
