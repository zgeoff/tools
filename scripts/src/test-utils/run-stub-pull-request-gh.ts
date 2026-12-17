import { answerStubPullRequestGH } from './answer-stub-pull-request-gh.ts';

// The gh program that createStubPullRequestGH writes into a bin folder: answerStubPullRequestGH
// run as a process, for a command that starts gh from the shell.
const [statePath = '', ...args] = process.argv.slice(2);

const result = await answerStubPullRequestGH({ statePath, args, env: process.env });

process.stdout.write(result.stdout);
process.stderr.write(result.stderr);
process.exit(result.exitCode);
