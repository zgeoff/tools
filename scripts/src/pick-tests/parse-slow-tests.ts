import type { SlowTest, SlowTests } from './types.ts';

export type SlowTestsParse =
  | { readonly kind: 'parsed'; readonly slowTests: SlowTests }
  | { readonly kind: 'refused'; readonly reason: string };

// Reads the slowTests field of the JSON that `chex ci-plan --json` prints. A plan without the field
// has no slow tests.
export function parseSlowTests(planText: string): SlowTestsParse {
  let plan: unknown;

  try {
    plan = JSON.parse(planText);
  } catch {
    return { kind: 'refused', reason: 'chex ci-plan --json did not print JSON' };
  }

  if (!isRecord(plan)) {
    return { kind: 'refused', reason: 'the plan from chex ci-plan is not an object' };
  }

  const field = plan['slowTests'];

  if (field === undefined) {
    return { kind: 'parsed', slowTests: {} };
  }

  if (!isRecord(field)) {
    return { kind: 'refused', reason: 'slowTests in the plan is not an object' };
  }

  const entries: [string, SlowTest][] = [];

  for (const [name, value] of Object.entries(field)) {
    const test = parseSlowTest(value);

    if (test === null) {
      return {
        kind: 'refused',
        reason: `the slow test ${name} has an entry that is not understood`,
      };
    }

    entries.push([name, test]);
  }

  // fromEntries defines each name as an own property, which a name such as __proto__ needs.
  return { kind: 'parsed', slowTests: Object.fromEntries(entries) };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseSlowTest(value: unknown): SlowTest | null {
  if (value === 'always' || value === 'daily') {
    return value;
  }

  if (!isRecord(value)) {
    return null;
  }

  const paths = value['runWhenChanged'];

  if (!Array.isArray(paths) || !paths.every((path): path is string => typeof path === 'string')) {
    return null;
  }

  return { runWhenChanged: paths };
}
