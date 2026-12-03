import { expect, test } from 'bun:test';
import { renderSyncSummary } from './render-sync-summary.ts';

test('it lists the outcome of each repo and warns about an unlisted repo', () => {
  const summary = renderSyncSummary({
    results: [
      { repo: 'example/a', outcome: 'current' },
      { repo: 'example/b', outcome: 'updated', pr: 7, entries: ['editorconfig', 'socket'] },
      { repo: 'example/c', outcome: 'pending', pr: 3 },
      { repo: 'example/d', outcome: 'held', pr: 5 },
      { repo: 'example/e', outcome: 'closed', pr: 9 },
      { repo: 'example/f', outcome: 'skipped', reason: 'not-central' },
      { repo: 'example/g', outcome: 'failed', reason: 'bad | line\nsecond' },
    ],
    unlisted: ['example/h'],
  });

  expect(summary).toBe(
    [
      '## Repo sync',
      '',
      '| Repo | Outcome | Detail |',
      '| --- | --- | --- |',
      '| example/a | current |  |',
      '| example/b | updated | #7: editorconfig, socket |',
      '| example/c | pending | #3 |',
      '| example/d | held | #5 |',
      '| example/e | closed | #9 |',
      '| example/f | skipped | not-central |',
      '| example/g | failed | bad / line second |',
      '',
      'The sync App is installed on example/h, which sync/repos.json does not list.',
      '',
    ].join('\n'),
  );
});
