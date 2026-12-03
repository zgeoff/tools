import { findField } from './find-field.ts';

const defaultLabel = 'autorelease: pending';

// release-please marks a release PR with the `label` of its config, which a package may set too,
// and looks for that label on a merged PR. A label setting holds one label or a comma-separated
// list. Returns the default label for a config that sets none, or for no config.
export function parsePendingLabels(configText: string | null): string[] {
  if (configText === null) {
    return [defaultLabel];
  }

  const config: unknown = JSON.parse(configText);
  const packages = findField(config, 'packages');

  const packageSettings: unknown[] =
    typeof packages === 'object' && packages !== null ? Object.values(packages) : [];

  const labels = [config, ...packageSettings].flatMap((settings) => {
    const label = findField(settings, 'label');

    return typeof label === 'string' ? label.split(',').map((part) => part.trim()) : [];
  });

  const named = [...new Set(labels.filter((label) => label !== ''))];

  return named.length === 0 ? [defaultLabel] : named;
}
