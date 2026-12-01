import { match } from 'ts-pattern';
import type { RelatedTest } from './types.ts';

export type RelatedTestPlan =
  | { readonly kind: 'none'; readonly message: string }
  | {
      readonly kind: 'run';
      readonly tests: readonly RelatedTest[];

      readonly message: string;
    };

export interface RelatedTestPlanRequest {
  // The tests in the order the run takes them: beside the changed files first, then the rest.
  readonly related: readonly RelatedTest[];

  // The shared test inputs the branch changes, such as a helper under test-utils/ or a bunfig.
  readonly shared: readonly string[];

  readonly maxTestFiles: number;
}

// A push runs at most the cap's worth of tests, so a wide branch still gets a bounded run of the
// tests nearest its changes, and CI runs the rest.
export function pickRelatedTestPlan(request: Readonly<RelatedTestPlanRequest>): RelatedTestPlan {
  const seen = new Set<string>();

  const related = request.related.filter((entry) => {
    const isNew = !seen.has(entry.test);

    seen.add(entry.test);

    return isNew;
  });

  if (related.length === 0) {
    return { kind: 'none', message: formatNoneMessage(request.shared) };
  }

  const tests = related.slice(0, request.maxTestFiles);

  const header =
    related.length > tests.length
      ? `runs ${tests.length} of the ${related.length} unit test files related to the branch, the nearest first, because ${request.maxTestFiles} is the cap; CI runs the rest`
      : `runs ${tests.length} unit test ${tests.length === 1 ? 'file' : 'files'} related to the branch`;

  return {
    kind: 'run',
    tests,
    message: [header, ...tests.map((entry) => `  ${formatReason(entry)}`)].join('\n'),
  };
}

function formatNoneMessage(shared: readonly string[]): string {
  const base = 'runs no tests, because no unit test sits beside a changed file';

  return shared.length === 0 ? base : `${base}, imports ${shared.join(', ')} or runs under it`;
}

function formatReason(entry: RelatedTest): string {
  return match(entry)
    .with({ kind: 'changed' }, (changed) => `${changed.test}, which the branch changes`)
    .with({ kind: 'sibling' }, (sibling) => `${sibling.test}, beside ${sibling.source}`)
    .with(
      { kind: 'importer', depth: 1 },
      (importer) => `${importer.test}, which imports ${importer.helper}`,
    )
    .with(
      { kind: 'importer' },
      (importer) => `${importer.test}, which imports ${importer.helper} through other files`,
    )
    .with({ kind: 'bunfig' }, (bunfig) => `${bunfig.test}, which runs under ${bunfig.bunfig}`)
    .with(
      { kind: 'unimported' },
      (unimported) =>
        `${unimported.test}, which runs under ${unimported.bunfig}, because no unit test imports ${unimported.helper}`,
    )
    .exhaustive();
}
