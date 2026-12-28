import type { PushFacts, SlowTestRow, SlowTests } from './types.ts';

export interface SlowTestChoice {
  readonly event: string;

  // The test names a dispatch asked for; none runs every test that isn't daily.
  readonly only: readonly string[];

  readonly slowTests: SlowTests;

  readonly push: PushFacts;
}

export type SlowTestPick =
  | { readonly kind: 'picked'; readonly rows: readonly SlowTestRow[] }
  | { readonly kind: 'refused'; readonly message: string };

export function pickSlowTestRuns(choice: Readonly<SlowTestChoice>): SlowTestPick {
  const names = Object.keys(choice.slowTests);

  if (choice.event === 'schedule') {
    return picked(names.map((name) => ({ name, run: true, why: 'the schedule runs every test' })));
  }

  if (choice.event === 'workflow_dispatch') {
    return pickDispatchRuns(choice, names);
  }

  if (choice.event === 'push') {
    return picked(names.map((name) => pickPushRow(choice, name)));
  }

  return picked(
    names.map((name) =>
      pickUnlessDaily(choice, name, `the ${choice.event} event runs every test but the daily ones`),
    ),
  );
}

function picked(rows: readonly SlowTestRow[]): SlowTestPick {
  return { kind: 'picked', rows };
}

function pickDispatchRuns(
  choice: Readonly<SlowTestChoice>,
  names: readonly string[],
): SlowTestPick {
  const unknown = choice.only.filter((name) => !names.includes(name));

  if (unknown.length > 0) {
    return {
      kind: 'refused',
      message: `only names ${unknown.join(', ')}, which slow-tests does not list; it lists ${names.join(', ') || 'no tests'}`,
    };
  }

  if (choice.only.length === 0) {
    return picked(
      names.map((name) =>
        pickUnlessDaily(choice, name, 'a dispatch with no only runs every test but the daily ones'),
      ),
    );
  }

  return picked(
    names.map((name) =>
      choice.only.includes(name)
        ? { name, run: true, why: 'the dispatch names it' }
        : { name, run: false, why: 'the dispatch does not name it' },
    ),
  );
}

function pickUnlessDaily(choice: Readonly<SlowTestChoice>, name: string, why: string): SlowTestRow {
  return choice.slowTests[name] === 'daily'
    ? { name, run: false, why: 'a daily test runs on the schedule' }
    : { name, run: true, why };
}

function pickPushRow(choice: Readonly<SlowTestChoice>, name: string): SlowTestRow {
  const test = choice.slowTests[name];

  if (test === 'daily') {
    return { name, run: false, why: 'a daily test runs on the schedule' };
  }

  if (choice.push.kind === 'run-all') {
    return { name, run: true, why: choice.push.reason };
  }

  if (test === 'always') {
    return { name, run: true, why: 'it always runs' };
  }

  if (choice.push.kind === 'image-pins') {
    const files = choice.push.files.join(', ');

    return { name, run: false, why: `only image pins changed, in ${files}` };
  }

  if (test === 'always-except-image-pins') {
    return { name, run: true, why: 'more than image pins changed' };
  }

  const matches = choice.push.matches[name] ?? [];

  return matches.length > 0
    ? { name, run: true, why: matches.join('; ') }
    : { name, run: false, why: 'no changed file matches its paths' };
}
