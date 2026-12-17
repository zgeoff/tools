// GitHub lists a `::warning::` line on the run's summary, where a log line would go unread.
export function formatTestMemoryWarning(
  message: string,
  environment: Readonly<Record<string, string | undefined>>,
): string {
  return environment['GITHUB_ACTIONS'] === 'true'
    ? `::warning title=rig test memory::${message}\n`
    : `rig: ${message}\n`;
}
