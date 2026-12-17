import { runCommand } from '../ci/run-command.ts';
import type { RunCommand } from '../ci/run-command.ts';
import { answerStubPullRequestGH } from './answer-stub-pull-request-gh.ts';

// A runCommand that answers each gh command from the pull requests in the state file, as the gh
// that createStubPullRequestGH writes would, and runs every other command for real.
export function makeStubPullRequestRunner(statePath: string): RunCommand {
  return (argv, options) => {
    const [program, ...args] = argv;

    if (program !== 'gh') {
      return runCommand(argv, options);
    }

    return answerStubPullRequestGH({ statePath, args, env: options.env });
  };
}
