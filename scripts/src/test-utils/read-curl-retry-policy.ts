// Returns the curl command's fail-early flag and retry count as one line, such as
// `--fail-early, --retry 6`, so a check can compare whole commands by their exact arguments.
export function readCurlRetryPolicy(command: string): string {
  const tokens = command.split(/\s+/u);
  const failEarly = tokens.includes('--fail-early') ? '--fail-early' : 'no --fail-early';
  const retryIndex = tokens.indexOf('--retry');
  const retry = retryIndex === -1 ? 'no --retry' : `--retry ${tokens[retryIndex + 1] ?? ''}`;

  return `${failEarly}, ${retry}`;
}
