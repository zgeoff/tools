// A person sets this to run a folder, a lane or the whole suite on a machine where CI isn't set.
export const wideRunOverrideName = 'RIG_ALLOW_WIDE_RUN';

// A run is an agent host's run when neither CI nor the wide-run override is on. Only such a run is
// refused a wide selection and bails at its first failure.
export function isAgentHostRun(environment: Readonly<Record<string, string | undefined>>): boolean {
  return !isSwitchedOn(environment['CI']) && !isSwitchedOn(environment[wideRunOverrideName]);
}

function isSwitchedOn(value: string | undefined): boolean {
  return value !== undefined && value !== '' && value !== '0' && value !== 'false';
}
