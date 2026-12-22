import { expect, test } from 'bun:test';
import { collectClearedSyncAlarms } from './collect-cleared-sync-alarms.ts';

test('it collects every alarm whose pull request is no longer open', () => {
  const cleared = collectClearedSyncAlarms({
    pullRequests: [],
    issues: [
      {
        number: 9,
        title: 'repo-sync: pull request #41 is red for more than a day',
        author: 'app/github-actions',
      },
      {
        number: 12,
        title: 'repo-sync: pull request #57 is red for more than a day',
        author: 'app/github-actions',
      },
    ],
  });

  expect(cleared).toStrictEqual([
    { issueNumber: 9, pullRequestNumber: 41 },
    { issueNumber: 12, pullRequestNumber: 57 },
  ]);
});

test.each([
  ['red', true],
  ['not red', false],
])('it keeps an alarm whose pull request is open and %s', (_label, red) => {
  const cleared = collectClearedSyncAlarms({
    pullRequests: [
      {
        number: 41,
        url: 'https://github.com/example/app/pull/41',
        createdAt: '2026-03-10T09:00:00Z',
        red,
      },
    ],
    issues: [
      {
        number: 9,
        title: 'repo-sync: pull request #41 is red for more than a day',
        author: 'app/github-actions',
      },
    ],
  });

  expect(cleared).toStrictEqual([]);
});

test.each([
  [
    'a person opened under the alarm title',
    'repo-sync: pull request #41 is red for more than a day',
    'casey',
  ],
  [
    'another app opened under the alarm title',
    'repo-sync: pull request #41 is red for more than a day',
    'app/renovate',
  ],
  ['another workflow opened', 'outdated dependencies: weekly report', 'app/github-actions'],
  [
    'another workflow opened with the alarm title inside its own',
    'Re: repo-sync: pull request #41 is red for more than a day',
    'app/github-actions',
  ],
])('it leaves alone an issue that %s', (_label, title, author) => {
  const cleared = collectClearedSyncAlarms({
    pullRequests: [],
    issues: [{ number: 9, title, author }],
  });

  expect(cleared).toStrictEqual([]);
});
