// Seven days, the gate the zgeoff repos set, for a repo whose bunfig.toml doesn't set it.
const defaultGateSeconds = 604_800;

export function parseGateSeconds(bunfig: string | undefined): number {
  const gate = /^[ \t]*minimumReleaseAge\s*=\s*(?<seconds>\d+)/mu.exec(bunfig ?? '');

  return gate?.groups?.['seconds'] === undefined
    ? defaultGateSeconds
    : Number(gate.groups['seconds']);
}
