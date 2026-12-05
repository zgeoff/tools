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
    'the head only adds lines and the title has no mark',
    {
      before: { exitCode: 0, stdout: 'add(a, b)\n', stderr: '' },
      head: { exitCode: 0, stdout: 'add(a, b)\nsub(a, b)\n', stderr: '' },
      title: 'feat: add sub',
      diff: '--- against\n+++ head\n@@ -1 +1,2 @@\n add(a, b)\n+sub(a, b)\n',
    },
    {
      exitCode: 0,
      message:
        '--- against\n+++ head\n@@ -1 +1,2 @@\n add(a, b)\n+sub(a, b)\nthe API only grew, so the title needs no breaking marker\n',
    },
  ],
  [
    'the head removes a line next to an added one',
    {
      before: { exitCode: 0, stdout: 'add(a, b)\n', stderr: '' },
      head: { exitCode: 0, stdout: 'sub(a, b)\n', stderr: '' },
      title: 'feat: swap',
      diff: '--- against\n+++ head\n@@ -1 +1 @@\n-add(a, b)\n+sub(a, b)\n',
    },
    {
      exitCode: 1,
      message:
        '--- against\n+++ head\n@@ -1 +1 @@\n-add(a, b)\n+sub(a, b)\n::error::the API changed, so mark the pull request title as breaking, such as `feat(api)!: …`\n',
    },
  ],
  [
    'the head removes a line that starts with two dashes',
    {
      before: { exitCode: 0, stdout: '-- note\nadd\n', stderr: '' },
      head: { exitCode: 0, stdout: 'add\n', stderr: '' },
      title: 'feat: drop',
      diff: '--- against\n+++ head\n@@ -1,2 +1 @@\n--- note\n add\n',
    },
    {
      exitCode: 1,
      message:
        '--- against\n+++ head\n@@ -1,2 +1 @@\n--- note\n add\n::error::the API changed, so mark the pull request title as breaking, such as `feat(api)!: …`\n',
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
