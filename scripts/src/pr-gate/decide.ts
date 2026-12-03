export interface GateDecision {
  readonly verdict: string | undefined;

  readonly writeOutput: (text: string) => void;
}

// Returns the step's exit code: 0 for the verdict pass, and 1 for any other.
export function decide(decision: Readonly<GateDecision>): number {
  if (decision.verdict === 'pass') {
    decision.writeOutput('The pull request passes: every job succeeded or was skipped.\n');

    return 0;
  }

  const reason =
    decision.verdict === 'fail'
      ? 'a job failed or was cancelled, or the jobs the gate was given are empty or invalid'
      : 'the read step wrote no verdict, which happens when it could not start, such as when the checks job wrote a results output over the 128 KB a variable can hold';

  decision.writeOutput(
    `::error::The pull request fails the gate: ${reason}. See the Read the jobs step.\n`,
  );

  return 1;
}

if (import.meta.main) {
  process.exitCode = decide({
    verdict: process.env['VERDICT'],
    writeOutput: (text) => {
      process.stdout.write(text);
    },
  });
}
