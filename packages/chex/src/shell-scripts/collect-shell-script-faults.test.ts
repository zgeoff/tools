import { expect, test } from 'bun:test';
import { collectShellScriptFaults } from './collect-shell-script-faults.ts';

test('it returns nothing when the allowed paths and the scripts match', () => {
  expect(
    collectShellScriptFaults([{ path: 'deploy/brew.sh', isBats: false }], ['deploy/brew.sh']),
  ).toStrictEqual([]);
});

test('it tells a script to be TypeScript and a bats suite to be a bun test', () => {
  expect(
    collectShellScriptFaults(
      [
        { path: 'brew.sh', isBats: false },
        { path: 'brew.bats', isBats: true },
      ],
      [],
    ),
  ).toStrictEqual([
    'brew.sh is a shell script, which shellScripts.allowed in chex.config.ts leaves out. Write it in TypeScript run by Bun, or add its path to shellScripts.allowed in chex.config.ts with the reason it must stay a shell script.',
    'brew.bats is a shell script, which shellScripts.allowed in chex.config.ts leaves out. Write it as a bun test, or add its path to shellScripts.allowed in chex.config.ts with the reason it must stay a shell script.',
  ]);
});
