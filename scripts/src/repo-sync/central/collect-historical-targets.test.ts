import { expect, test } from 'bun:test';
import { collectHistoricalTargets } from './collect-historical-targets.ts';

test('it collects each target in the diffs of the manifest, once and sorted', () => {
  const log = [
    '+        "target": ".editorconfig"',
    '-        "target": "scripts/old.sh",',
    ' "target": ".editorconfig"',
    '+        "source": "scripts/not-a-target.sh"',
  ].join('\n');

  expect(collectHistoricalTargets(log)).toStrictEqual(['.editorconfig', 'scripts/old.sh']);
});
