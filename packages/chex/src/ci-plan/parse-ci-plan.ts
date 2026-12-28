import { LineCounter, parseDocument } from 'yaml';
import { collectSharedChecks } from './collect-shared-checks.ts';
import { laneNames } from './plan-check-scripts.ts';

export type SlowTestRule =
  | { readonly runWhenChanged: readonly string[] }
  | 'always'
  | 'always-except-image-pins'
  | 'daily';

// The patterns of the image pins in each file, by the file's path.
export type ImagePins = Readonly<Record<string, readonly string[]>>;

export interface CIPlan {
  readonly scripts: readonly string[];
  readonly nodeVersion: string | null;
  readonly timeoutMinutes: number;
  readonly slowTests: Readonly<Record<string, SlowTestRule>>;
  readonly imagePins: ImagePins;
}

export type CIPlanOutcome =
  | { readonly kind: 'planned'; readonly plan: CIPlan }
  | { readonly kind: 'invalid'; readonly errors: readonly string[] };

export interface CIPlanSource {
  // The text of .github/ci.yml, or undefined when the repo has no such file.
  readonly settingsText: string | undefined;

  // The scripts package.json defines, by name, or undefined when the repo has no package.json.
  readonly packageScripts: Readonly<Record<string, string>> | undefined;
}

export const standardScripts = ['format:check', 'lint', 'typecheck', 'deadcode', 'test'] as const;
const knownKeys = ['scripts', 'node-version', 'timeout-minutes', 'slow-tests', 'image-pins'];
const settingsFile = '.github/ci.yml';

export function parseCIPlan(source: CIPlanSource): CIPlanOutcome {
  const definedScripts = Object.keys(source.packageScripts ?? {});
  const standard = standardScripts.filter((name) => definedScripts.includes(name));

  if (source.settingsText === undefined || source.settingsText.trim() === '') {
    return { kind: 'planned', plan: buildDefaultPlan(standard) };
  }

  const parsed = parseYAMLText(source.settingsText);

  if (parsed.kind === 'invalid') {
    return parsed;
  }

  const document = parsed.value;

  if (document === null) {
    return { kind: 'planned', plan: buildDefaultPlan(standard) };
  }

  if (!isRecord(document)) {
    return invalid([`${settingsFile} must be a map of settings; write keys such as scripts.`]);
  }

  const unknownKeys = Object.keys(document)
    .filter((key) => !knownKeys.includes(key))
    .map(
      (key) =>
        `${settingsFile} has the unknown key "${key}"; remove it, or use one of ${knownKeys.join(', ')}.`,
    );

  const scripts = parseScripts(document['scripts'], source.packageScripts, standard);
  const nodeVersion = parseNodeVersion(document['node-version']);
  const timeoutMinutes = parseTimeoutMinutes(document['timeout-minutes']);
  const slowTests = parseSlowTests(document['slow-tests']);
  const imagePins = parseImagePins(document['image-pins']);

  const errors = [
    ...unknownKeys,
    ...scripts.errors,
    ...nodeVersion.errors,
    ...timeoutMinutes.errors,
    ...slowTests.errors,
    ...imagePins.errors,
  ];

  if (errors.length > 0) {
    return invalid(errors);
  }

  return {
    kind: 'planned',
    plan: {
      scripts: scripts.value,
      nodeVersion: nodeVersion.value,
      timeoutMinutes: timeoutMinutes.value,
      slowTests: slowTests.value,
      imagePins: imagePins.value,
    },
  };
}

const defaultTimeoutMinutes = 20;

function buildDefaultPlan(scripts: readonly string[]): CIPlan {
  return {
    scripts,
    nodeVersion: null,
    timeoutMinutes: defaultTimeoutMinutes,
    slowTests: {},
    imagePins: {},
  };
}

function parseYAMLText(
  text: string,
):
  | { readonly kind: 'parsed'; readonly value: unknown }
  | { readonly kind: 'invalid'; readonly errors: readonly string[] } {
  const lineCounter = new LineCounter();

  const document = parseDocument(text, { lineCounter, uniqueKeys: true });

  if (document.errors.length > 0) {
    return {
      kind: 'invalid',
      errors: document.errors.map((error) => {
        const line = error.linePos?.[0].line;
        const place = line === undefined ? '' : ` at line ${line}`;

        return error.code === 'DUPLICATE_KEY'
          ? `${settingsFile} repeats a key${place}; keep one.`
          : `${settingsFile} is not valid YAML (${error.message.split('\n')[0]}); fix the syntax.`;
      }),
    };
  }

  return { kind: 'parsed', value: document.toJS() };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function invalid(errors: readonly string[]): CIPlanOutcome {
  return { kind: 'invalid', errors };
}

interface Read<Value> {
  readonly value: Value;
  readonly errors: readonly string[];
}

function parseScripts(
  value: unknown,
  packageScripts: Readonly<Record<string, string>> | undefined,
  standard: readonly string[],
): Read<readonly string[]> {
  if (value === undefined) {
    return { value: standard, errors: [] };
  }

  if (!Array.isArray(value) || !value.every((name) => typeof name === 'string')) {
    return {
      value: [],
      errors: [`${settingsFile} scripts must be a list of package.json script names.`],
    };
  }

  const names: string[] = value;
  const errors: string[] = [];

  for (const [index, name] of names.entries()) {
    if (names.indexOf(name) !== index) {
      errors.push(`${settingsFile} names the script "${name}" twice; list it once.`);
    }

    errors.push(...collectScriptErrors(name, packageScripts));
  }

  return { value: packageScripts === undefined ? [] : names, errors };
}

function collectScriptErrors(
  name: string,
  packageScripts: Readonly<Record<string, string>> | undefined,
): string[] {
  if (name === 'audit') {
    return [
      `${settingsFile} lists "audit", which the shared checks already run; remove it from scripts.`,
    ];
  }

  if (laneNames.some((lane) => name === `test:${lane}`)) {
    return [
      `${settingsFile} lists "${name}", a test lane; remove it from scripts and give it a slow-tests entry.`,
    ];
  }

  // The shared checks run in every plan, so a listed script that repeats one runs it twice.
  const sharedChecks =
    name === 'check:docs' ? ['check:docs'] : collectSharedChecks(packageScripts?.[name]);

  if (sharedChecks.length > 0) {
    return [
      `${settingsFile} lists "${name}", which runs ${sharedChecks.join(', ')}, a shared check that every run already makes; remove it from scripts.`,
    ];
  }

  if (packageScripts !== undefined && !(name in packageScripts)) {
    return [
      `${settingsFile} lists "${name}", but package.json defines no script of that name; add the script or remove it from scripts.`,
    ];
  }

  return [];
}

function parseNodeVersion(value: unknown): Read<string | null> {
  if (value === undefined || value === null) {
    return { value: null, errors: [] };
  }

  if (typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))) {
    return { value: String(value), errors: [] };
  }

  return {
    value: null,
    errors: [`${settingsFile} node-version must be a version such as 24.`],
  };
}

function parseTimeoutMinutes(value: unknown): Read<number> {
  if (value === undefined || value === null) {
    return { value: defaultTimeoutMinutes, errors: [] };
  }

  if (typeof value === 'number' && Number.isInteger(value) && value > 0) {
    return { value, errors: [] };
  }

  return {
    value: defaultTimeoutMinutes,
    errors: [`${settingsFile} timeout-minutes must be a whole number of minutes above 0.`],
  };
}

function parseSlowTests(value: unknown): Read<Record<string, SlowTestRule>> {
  if (value === undefined || value === null) {
    return { value: {}, errors: [] };
  }

  if (!isRecord(value)) {
    return {
      value: {},
      errors: [`${settingsFile} slow-tests must be a map with one entry per slow-test job.`],
    };
  }

  const rules: [string, SlowTestRule][] = [];
  const errors: string[] = [];

  for (const [name, entry] of Object.entries(value)) {
    const read = parseSlowTestRule(name, entry);

    if (read.kind === 'rule') {
      rules.push([name, read.rule]);
    } else {
      errors.push(read.message);
    }
  }

  return { value: Object.fromEntries(rules), errors };
}

type SlowTestParse =
  | { readonly kind: 'rule'; readonly rule: SlowTestRule }
  | { readonly kind: 'invalid'; readonly message: string };

const slowTestForms =
  'write it as always, always-except-image-pins, daily, or { run-when-changed: [globs] } with at least one glob';

function parseSlowTestRule(name: string, entry: unknown): SlowTestParse {
  if (entry === 'always' || entry === 'always-except-image-pins' || entry === 'daily') {
    return { kind: 'rule', rule: entry };
  }

  const notValid: SlowTestParse = {
    kind: 'invalid',
    message: `${settingsFile} slow-tests entry "${name}" is not valid; ${slowTestForms}.`,
  };

  if (!isRecord(entry)) {
    return notValid;
  }

  const unknownKey = Object.keys(entry).find((key) => key !== 'run-when-changed');

  if (unknownKey !== undefined) {
    return {
      kind: 'invalid',
      message: `${settingsFile} slow-tests entry "${name}" has the unknown key "${unknownKey}"; ${slowTestForms}.`,
    };
  }

  const globs = entry['run-when-changed'];

  if (
    !Array.isArray(globs) ||
    globs.length === 0 ||
    !globs.every((glob) => typeof glob === 'string' && glob !== '')
  ) {
    return notValid;
  }

  const runWhenChanged = globs.filter((glob): glob is string => typeof glob === 'string');

  return { kind: 'rule', rule: { runWhenChanged } };
}

function parseImagePins(value: unknown): Read<ImagePins> {
  if (value === undefined || value === null) {
    return { value: {}, errors: [] };
  }

  if (!isRecord(value)) {
    return {
      value: {},
      errors: [`${settingsFile} image-pins must be a map from a file's path to its patterns.`],
    };
  }

  const pins: [string, readonly string[]][] = [];
  const errors: string[] = [];

  for (const [path, patterns] of Object.entries(value)) {
    if (
      path !== '' &&
      Array.isArray(patterns) &&
      patterns.length > 0 &&
      patterns.every((pattern) => isPinPattern(pattern))
    ) {
      pins.push([path, patterns]);
    } else {
      errors.push(
        `${settingsFile} image-pins entry "${path}" is not valid; write the path of a file, and list at least one regular expression, each with a capture group around the text that a new pin changes.`,
      );
    }
  }

  return { value: Object.fromEntries(pins), errors };
}

// A pattern with no capture group marks no text that may change, so it is a mistake.
function isPinPattern(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false;
  }

  try {
    // Compiled alone first, because the added alternative can complete a broken pattern.
    const pattern = new RegExp(value, 'dgmu');

    // The empty alternative always matches, so the match lists every group of the pattern.
    const match = new RegExp(`${pattern.source}|`, pattern.flags).exec('');

    return match !== null && match.length > 1;
  } catch {
    return false;
  }
}
