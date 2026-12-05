import { expect, test } from 'bun:test';
import { pickScriptRuns } from './pick-script-runs.ts';

test.each([
  {
    title: 'the command as it is with no filter folder',
    input: { command: ['tsgo', '--noEmit'], extraArgs: [], filterFolders: [] },
    expected: [{ argv: ['tsgo', '--noEmit'], cwd: undefined }],
  },
  {
    title: 'each filtered folder for a program that checks its own folder, without the filter',
    input: {
      command: ['tsgo', '--noEmit', '--filter', 'spout', '-F', 'lid'],
      extraArgs: ['--filter', 'spout', '-F', 'lid'],
      filterFolders: ['/srv/libs/spout', '/srv/apps/lid'],
    },
    expected: [
      { argv: ['tsgo', '--noEmit'], cwd: '/srv/libs/spout' },
      { argv: ['tsgo', '--noEmit'], cwd: '/srv/apps/lid' },
    ],
  },
  {
    title: 'the other caller arguments with the filter removed',
    input: {
      command: ['/x/node_modules/.bin/tsgo', '--noEmit', '--pretty', '--filter=spout'],
      extraArgs: ['--pretty', '--filter=spout'],
      filterFolders: ['/srv/libs/spout'],
    },
    expected: [
      { argv: ['/x/node_modules/.bin/tsgo', '--noEmit', '--pretty'], cwd: '/srv/libs/spout' },
    ],
  },
  {
    title:
      'one run without the filter for a program that checks its own folder and no package matched',
    input: {
      command: ['tsgo', '--noEmit', '--filter', 'saucer'],
      extraArgs: ['--filter', 'saucer'],
      filterFolders: [],
    },
    expected: [{ argv: ['tsgo', '--noEmit'], cwd: undefined }],
  },
  {
    title: 'the filter passed on to a program that knows it',
    input: {
      command: ['turbo', 'run', 'typecheck', '--filter', 'spout'],
      extraArgs: ['--filter', 'spout'],
      filterFolders: ['/srv/libs/spout'],
    },
    expected: [{ argv: ['turbo', 'run', 'typecheck', '--filter', 'spout'], cwd: undefined }],
  },
])('it picks $title', (row) => {
  expect(pickScriptRuns(row.input)).toStrictEqual([...row.expected]);
});
