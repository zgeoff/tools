// A unit test that `rig related` runs, with the reason it chose the test.
export type RelatedTest =
  | { readonly kind: 'changed'; readonly test: string }
  | { readonly kind: 'sibling'; readonly test: string; readonly source: string }
  | {
      readonly kind: 'importer';
      readonly test: string;
      readonly helper: string;

      // 1 when the test imports the helper itself, and one more for each file between them.
      readonly depth: number;
    }
  | { readonly kind: 'bunfig'; readonly test: string; readonly bunfig: string }
  | {
      // A test under the bunfig that would run the helper, when no unit test imports the helper,
      // as with a preload or an import whose path the code builds at run time.
      readonly kind: 'unimported';
      readonly test: string;
      readonly helper: string;
      readonly bunfig: string;
    };
