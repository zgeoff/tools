import { join } from 'node:path';
import { buildCIPlanOutput } from './build-ci-plan-output.ts';

export interface CIPlanJSONStep {
  readonly cwd: string;
  readonly readText: (path: string) => Promise<string | undefined>;
  readonly writeOutput: (text: string) => void;
}

export async function writeCIPlanJSON(step: Readonly<CIPlanJSONStep>): Promise<number> {
  const settingsText = await step.readText(join(step.cwd, '.github', 'ci.yml'));
  const packageText = await step.readText(join(step.cwd, 'package.json'));

  const output = buildCIPlanOutput(settingsText, packageText);

  for (const line of output.lines) {
    step.writeOutput(`${line}\n`);
  }

  return output.exitCode;
}
