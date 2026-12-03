export type MainRecheck = 'proceed' | 'moved';

// Whether main still holds the commit the run built on. The run checked the pins against that
// commit, so a newer main can pin a commit that the run is about to move back.
export function pickMainRecheck(readHead: string, currentHead: string | null): MainRecheck {
  return currentHead === readHead ? 'proceed' : 'moved';
}
