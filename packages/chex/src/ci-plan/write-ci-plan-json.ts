import { join } from 'node:path';
import { parseCIPlan } from './parse-ci-plan.ts';

export interface CIPlanJSONStep {
  readonly cwd: string;
  readonly readText: (path: string) => Promise<string | undefined>;
  readonly writeOutput: (text: string) => void;
}

// Prints the plan as one line of JSON and returns 0, or prints each error as a workflow error
// annotation and returns 1.
export async function writeCIPlanJSON(step: Readonly<CIPlanJSONStep>): Promise<number> {
  const settingsText = await step.readText(join(step.cwd, '.github', 'ci.yml'));
  const packageText = await step.readText(join(step.cwd, 'package.json'));

  const packageJSON: unknown = packageText === undefined ? {} : JSON.parse(packageText);
  const definedScripts = Object.keys(findScripts(packageJSON));
  const outcome = parseCIPlan({ settingsText, definedScripts });

  if (outcome.kind === 'invalid') {
    for (const error of outcome.errors) {
      step.writeOutput(`::error::${error}\n`);
    }

    return 1;
  }

  step.writeOutput(`${JSON.stringify(outcome.plan)}\n`);

  return 0;
}

function findScripts(value: unknown): Readonly<Record<string, unknown>> {
  if (typeof value !== 'object' || value === null || !('scripts' in value)) {
    return {};
  }

  const scripts = value.scripts;

  return typeof scripts === 'object' && scripts !== null ? { ...scripts } : {};
}
