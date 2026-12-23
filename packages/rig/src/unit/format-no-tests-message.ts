export function formatNoTestsMessage(laneName: string): string {
  return `rig: the ${laneName} lane has no tests, so this run checked nothing: track a test file for it that rig.config.ts does not ignore, or remove its script and any entry for it in rig.config.ts\n`;
}
