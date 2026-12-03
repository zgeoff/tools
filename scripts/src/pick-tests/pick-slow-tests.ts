import { nodeFileSystem } from '../ci/node-file-system.ts';
import { runCommand } from '../ci/run-command.ts';
import { runPickStep } from './run-pick-step.ts';

process.exitCode = await runPickStep({
  env: process.env,
  fileSystem: nodeFileSystem,
  runCommand,
  writeOutput: (text) => {
    process.stdout.write(text);
  },
});
