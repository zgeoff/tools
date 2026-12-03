export type SlowTest = { readonly runWhenChanged: readonly string[] } | 'always' | 'daily';

// One entry per slow test, keyed by the test's job name.
export type SlowTests = Readonly<Record<string, SlowTest>>;

export interface SlowTestRow {
  readonly name: string;

  readonly run: boolean;

  readonly why: string;
}

// What a push found out about its diff against the base: either every test that isn't daily runs, for
// the reason given, or the lines "<file> matches <pattern>" for each test whose paths a changed file
// matched.
export type PushFacts =
  | { readonly kind: 'run-all'; readonly reason: string }
  | { readonly kind: 'diff'; readonly matches: Readonly<Record<string, readonly string[]>> };
