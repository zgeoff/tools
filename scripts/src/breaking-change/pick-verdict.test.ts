import { expect, test } from 'bun:test';
import { pickVerdict } from './pick-verdict.ts';

test.each([
  [
    'the outputs match',
    {
      before: { exitCode: 0, stdout: 'add(a, b)\n', stderr: '' },
      head: { exitCode: 0, stdout: 'add(a, b)\n', stderr: '' },
      title: 'fix: nothing',
      diff: '',
    },
    { exitCode: 0, message: 'the API is the same, so the title needs no breaking marker\n' },
  ],
  [
    'the outputs differ and the title marks a break',
    {
      before: { exitCode: 0, stdout: 'add(a, b)\n', stderr: '' },
      head: { exitCode: 0, stdout: 'sub(a, b)\n', stderr: '' },
      title: 'feat!: swap',
      diff: '-add\n+sub\n',
    },
    {
      exitCode: 0,
      message: '-add\n+sub\nthe API changed and the title marks a breaking change\n',
    },
  ],
  [
    'the outputs differ and the title has no mark',
    {
      before: { exitCode: 0, stdout: 'add(a, b)\n', stderr: '' },
      head: { exitCode: 0, stdout: 'sub(a, b)\n', stderr: '' },
      title: 'feat: swap',
      diff: '-add\n+sub\n',
    },
    {
      exitCode: 1,
      message:
        '-add\n+sub\n::error::the API changed, so mark the pull request title as breaking, such as `feat(api)!: …`\n',
    },
  ],
  [
    'the command fails only at the against commit',
    {
      before: { exitCode: 3, stdout: '', stderr: 'no contract\n' },
      head: { exitCode: 0, stdout: 'add(a, b)\n', stderr: '' },
      title: 'feat!: x',
      diff: '',
    },
    {
      exitCode: 1,
      message: '::error::the compare command exited with 3 at the commit abc123\nno contract\n',
    },
  ],
  [
    'the command fails only at the head',
    {
      before: { exitCode: 0, stdout: 'add(a, b)\n', stderr: '' },
      head: { exitCode: 2, stdout: '', stderr: 'boom\n' },
      title: 'feat!: x',
      diff: '',
    },
    {
      exitCode: 1,
      message: '::error::the compare command exited with 2 at the pull request head\nboom\n',
    },
  ],
  [
    'the command fails at both, which reports the head',
    {
      before: { exitCode: 3, stdout: '', stderr: 'old\n' },
      head: { exitCode: 2, stdout: '', stderr: 'new\n' },
      title: 'fix: x',
      diff: '',
    },
    {
      exitCode: 1,
      message: '::error::the compare command exited with 2 at the pull request head\nnew\n',
    },
  ],
])('#pickVerdict handles %s', (_name, input, expected) => {
  expect(pickVerdict({ ...input, againstSHA: 'abc123' })).toStrictEqual(expected);
});
