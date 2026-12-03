import { nodeFileSystem } from '../ci/node-file-system.ts';
import { runCommand } from '../ci/run-command.ts';
import type { PinnedToolStep } from '../ci/run-pinned-tool-step.ts';
import { runPinnedToolStep } from '../ci/run-pinned-tool-step.ts';
import { toolPins } from '../ci/tool-pins.ts';

// The tools the checks job's steps run, which the runner image lacks.
const checkTools = ['shfmt', 'actionlint', 'gitleaks'];

export interface CheckToolSetup {
  readonly env: PinnedToolStep['env'];

  readonly pins: PinnedToolStep['pins'];

  readonly fileSystem: PinnedToolStep['fileSystem'];

  readonly runCommand: PinnedToolStep['runCommand'];

  readonly writeOutput: (text: string) => void;
}

// Installs each tool in turn, and stops at the first one that fails. Returns the step's exit code.
export async function runCheckToolSetup(setup: Readonly<CheckToolSetup>): Promise<number> {
  for (const tool of checkTools) {
    const result = await runPinnedToolStep({
      args: [tool],
      env: { ...setup.env, SETUP_TOOL: 'true' },
      pins: setup.pins,
      fileSystem: setup.fileSystem,
      runCommand: setup.runCommand,
    });

    setup.writeOutput(result.output);

    if (result.exitCode !== 0) {
      return result.exitCode;
    }
  }

  return 0;
}

if (import.meta.main) {
  process.exitCode = await runCheckToolSetup({
    env: process.env,
    pins: toolPins,
    fileSystem: nodeFileSystem,
    runCommand,
    writeOutput: (text) => {
      process.stdout.write(text);
    },
  });
}
