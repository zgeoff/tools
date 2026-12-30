import { expect, test } from 'bun:test';
import { parseGateSeconds } from './parse-gate-seconds.ts';

test.each([
  ['the gate an indented key sets', '[install]\n  minimumReleaseAge = 1209600\n', 1_209_600],
  ['seven days when bunfig.toml sets no gate', '[install]\nexact = true\n', 604_800],
  ['seven days when the repo has no bunfig.toml', undefined, 604_800],
])('it reads %s', (_title, bunfig, seconds) => {
  expect(parseGateSeconds(bunfig)).toBe(seconds);
});
