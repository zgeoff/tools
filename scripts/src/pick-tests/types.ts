export type SlowTest =
  | { readonly runWhenChanged: readonly string[] }
  | 'always'
  | 'always-except-image-pins'
  | 'daily';

// The patterns of the image pins in each file, by the file's path. A pattern's capture groups hold
// the text that a pin change may change.
export type ImagePins = Readonly<Record<string, readonly string[]>>;

// One entry per slow test, keyed by the test's job name.
export type SlowTests = Readonly<Record<string, SlowTest>>;

export interface SlowTestRow {
  readonly name: string;

  readonly run: boolean;

  readonly why: string;
}

// What a push found out about its diff against the base: either every test that isn't daily runs, for
// the reason given, or only the image pins of the files given changed, or the lines
// "<file> matches <pattern>" for each test whose paths a changed file matched.
export type PushFacts =
  | { readonly kind: 'run-all'; readonly reason: string }
  | { readonly kind: 'image-pins'; readonly files: readonly string[] }
  | { readonly kind: 'diff'; readonly matches: Readonly<Record<string, readonly string[]>> };
