import { expect, test } from 'bun:test';
import { parsePendingLabels } from './parse-pending-labels.ts';

test('it returns the default label for no config', () => {
  expect(parsePendingLabels(null)).toStrictEqual(['autorelease: pending']);
});

test('it returns the default label for a config that sets none', () => {
  const config = JSON.stringify({ 'release-type': 'node', packages: { '.': {} } });

  expect(parsePendingLabels(config)).toStrictEqual(['autorelease: pending']);
});

test('it returns the label that the config sets', () => {
  const config = JSON.stringify({ label: 'release: pending', packages: { '.': {} } });

  expect(parsePendingLabels(config)).toStrictEqual(['release: pending']);
});

test('it returns each label of a comma-separated list and of each package', () => {
  const config = JSON.stringify({
    label: 'release: pending, kettle',
    packages: { 'packages/std': { label: 'std: pending' }, 'packages/cup': { label: 'kettle' } },
  });

  expect(parsePendingLabels(config)).toStrictEqual(['release: pending', 'kettle', 'std: pending']);
});
