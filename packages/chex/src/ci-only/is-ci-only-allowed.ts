export const overrideVariable = 'CHEX_ALLOW_CI_ONLY';

// True in CI, and when a person or a hook job sets the override. It reads only the environment,
// so a caller checks it before it reads anything from disk.
export function isCIOnlyAllowed(env: Readonly<Record<string, string | undefined>>): boolean {
  const ci = env['CI'];

  return (
    (ci !== undefined && ci !== '' && ci !== '0' && ci !== 'false') || env[overrideVariable] === '1'
  );
}
