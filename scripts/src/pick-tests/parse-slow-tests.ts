import type { ImagePins, SlowTest, SlowTests } from './types.ts';

export type SlowTestsParse =
  | { readonly kind: 'parsed'; readonly slowTests: SlowTests; readonly imagePins: ImagePins }
  | { readonly kind: 'refused'; readonly reason: string };

// Reads the slowTests and imagePins fields of the JSON that `chex ci-plan --json` prints. A plan
// without a field has no slow tests, or no image pins.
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

  const imagePins = parseImagePins(plan['imagePins']);

  if (imagePins === null) {
    return { kind: 'refused', reason: 'imagePins in the plan is not understood' };
  }

  const field = plan['slowTests'];

  if (field === undefined) {
    return { kind: 'parsed', slowTests: {}, imagePins };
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
  return { kind: 'parsed', slowTests: Object.fromEntries(entries), imagePins };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseImagePins(field: unknown): ImagePins | null {
  if (field === undefined) {
    return {};
  }

  if (!isRecord(field)) {
    return null;
  }

  const entries: [string, readonly string[]][] = [];

  for (const [path, patterns] of Object.entries(field)) {
    if (!isStringList(patterns)) {
      return null;
    }

    entries.push([path, patterns]);
  }

  return Object.fromEntries(entries);
}

function isStringList(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function parseSlowTest(value: unknown): SlowTest | null {
  if (value === 'always' || value === 'always-except-image-pins' || value === 'daily') {
    return value;
  }

  if (!isRecord(value)) {
    return null;
  }

  const paths = value['runWhenChanged'];

  return isStringList(paths) ? { runWhenChanged: paths } : null;
}
