import { expect, test } from 'bun:test';
import { parseShellScriptsConfig } from './parse-shell-scripts-config.ts';

test('it reads each allowed path in the form git lists it', () => {
  expect(
    parseShellScriptsConfig({
      allowed: { './deploy//brew.sh': 'runs where there is no Bun', 'pour.sh': 'runs first' },
    }),
  ).toStrictEqual({ kind: 'parsed', allowed: ['deploy/brew.sh', 'pour.sh'] });
});

test.each([
  [null, 'it is no plain object'],
  [['brew.sh'], 'it is no plain object'],
  [{}, 'allowed is no plain object of paths and reasons'],
  [{ allowed: ['brew.sh'] }, 'allowed is no plain object of paths and reasons'],
  [{ allowed: { '../brew.sh': 'kept' } }, '"../brew.sh" is no path inside the repo'],
  [{ allowed: { '/etc/brew.sh': 'kept' } }, '"/etc/brew.sh" is no path inside the repo'],
  [{ allowed: { '': 'kept' } }, '"" is no path inside the repo'],
  [
    { allowed: { 'brew.sh': '' } },
    'allowed gives no reason for "brew.sh"; say why it must stay a shell script',
  ],
  [
    { allowed: { 'brew.sh': '  ' } },
    'allowed gives no reason for "brew.sh"; say why it must stay a shell script',
  ],
  [
    { allowed: { 'brew.sh': true } },
    'allowed gives no reason for "brew.sh"; say why it must stay a shell script',
  ],
])('it refuses %j', (config, reason) => {
  expect(parseShellScriptsConfig(config)).toStrictEqual({ kind: 'refused', reason });
});
