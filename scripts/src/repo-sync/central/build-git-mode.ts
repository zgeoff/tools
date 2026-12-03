const ownerExecuteBit = 0o100;

// The mode git records for a manifest file mode such as 0755.
export function buildGitMode(mode: string): string {
  return (Number.parseInt(mode, 8) & ownerExecuteBit) === 0 ? '100644' : '100755';
}
