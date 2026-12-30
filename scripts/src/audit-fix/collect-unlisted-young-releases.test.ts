import { expect, test } from 'bun:test';
import { collectUnlistedYoungReleases } from './collect-unlisted-young-releases.ts';

test('it collects a young locked release of an excluded package that no exclude and no fix names', () => {
  const unlisted = collectUnlistedYoungReleases({
    locked: [
      { name: 'left-pad', version: '1.2.0' },
      { name: 'left-pad', version: '2.1.0' },
      { name: 'left-pad', version: '3.0.0' },
      { name: 'left-pad', version: '4.0.0' },
      { name: 'left-pad', version: '5.0.0' },
      { name: 'left-pad', version: '6.0.0' },
      { name: 'qs', version: '6.0.0' },
    ],
    excludes: [
      {
        kind: 'dependency',
        name: 'left-pad',
        version: '1.2.0',
        range: '^1.0.0',
        publishedOn: '2026-12-28',
        agesPastGateOn: '2027-01-05',
      },
      {
        kind: 'dependency',
        name: 'left-pad',
        version: '5.0.0',
        range: '^5.0.0',
        publishedOn: '2026-12-28',
        agesPastGateOn: '2027-01-05',
      },
      { kind: 'first-party', name: '@zgeoff/std' },
    ],
    fixes: [{ name: 'left-pad', from: '0.9.0', to: '6.0.0', newerThanMinimumReleaseAge: true }],
    releases: new Map([
      [
        'left-pad',
        {
          versions: ['1.2.0', '2.1.0', '3.0.0', '5.0.0', '6.0.0'],
          deprecated: [],
          distTags: {},
          publishedAt: {
            '1.2.0': '2026-12-28T10:00:00.000Z',
            '2.1.0': '2026-12-29T10:00:00.000Z',
            '3.0.0': '2026-01-01T10:00:00.000Z',
            '5.0.0': '2026-12-28T10:00:00.000Z',
            '6.0.0': '2026-12-29T10:00:00.000Z',
          },
        },
      ],
    ]),
    gateSeconds: 604_800,
    nowMs: Date.parse('2026-12-30T10:00:00.000Z'),
  });

  expect(unlisted).toStrictEqual([
    { name: 'left-pad', version: '2.1.0' },
    { name: 'left-pad', version: '4.0.0' },
  ]);
});
