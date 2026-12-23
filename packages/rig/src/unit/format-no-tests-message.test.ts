import { expect, test } from 'bun:test';
import { formatNoTestsMessage } from './format-no-tests-message.ts';

test('it names the lane that has no tests, and says how to fix it', () => {
  expect(formatNoTestsMessage('docker')).toBe(
    'rig: the docker lane has no tests, so this run checked nothing: track a test file for it that rig.config.ts does not ignore, or remove its script and any entry for it in rig.config.ts\n',
  );
});
