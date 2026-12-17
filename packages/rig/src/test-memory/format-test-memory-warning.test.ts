import { expect, test } from 'bun:test';
import { formatTestMemoryWarning } from './format-test-memory-warning.ts';

test.each([
  ['a GitHub Actions run as an annotation', 'true', '::warning title=rig test memory::loaf grew\n'],
  ['any other run as a rig line', undefined, 'rig: loaf grew\n'],
  ['a run whose GITHUB_ACTIONS is not true as a rig line', 'false', 'rig: loaf grew\n'],
])('it formats the warning of %s', (_title, githubActions, line) => {
  expect(formatTestMemoryWarning('loaf grew', { GITHUB_ACTIONS: githubActions })).toBe(line);
});
