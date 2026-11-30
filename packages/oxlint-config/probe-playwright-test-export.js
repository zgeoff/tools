import { readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import buildCodeWithoutComments from './build-code-without-comments.js';

const answers = new Map();

export default function probePlaywrightTestExport(filename, specifier) {
  const module = readModuleFile(resolve(dirname(filename), specifier));

  if (module === null) {
    return false;
  }

  const cached = answers.get(module.file);

  if (cached?.mtimeMs === module.mtimeMs) {
    return cached.answer;
  }

  const text = readModuleText(module.file);
  const answer = text !== null && isExportedExtendedTest(buildCodeWithoutComments(text));

  answers.set(module.file, { mtimeMs: module.mtimeMs, answer });

  return answer;
}

function readModuleFile(base) {
  for (const candidate of buildCandidates(base)) {
    const stats = readStats(candidate);

    if (stats?.isFile()) {
      return { file: candidate, mtimeMs: stats.mtimeMs };
    }
  }

  return null;
}

const sourceSuffixes = new Map([
  ['.js', ['.ts', '.tsx', '.js']],
  ['.jsx', ['.tsx', '.jsx']],
  ['.mjs', ['.mts', '.mjs']],
  ['.cjs', ['.cts', '.cjs']],
]);
const bareSuffixes = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'];

function buildCandidates(base) {
  const suffix = extname(base);
  const mapped = sourceSuffixes.get(suffix);

  if (mapped !== undefined) {
    return mapped.map((mappedSuffix) => `${base.slice(0, -suffix.length)}${mappedSuffix}`);
  }

  return [
    base,
    ...bareSuffixes.map((bareSuffix) => `${base}${bareSuffix}`),
    ...bareSuffixes.map((bareSuffix) => join(base, `index${bareSuffix}`)),
  ];
}

// a path that is missing, too long or unreadable is no module, and must not stop the lint run
function readStats(path) {
  try {
    return statSync(path, { throwIfNoEntry: false }) ?? null;
  } catch {
    return null;
  }
}

function readModuleText(file) {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

const playwrightImport = /\bimport\s*\{(?<names>[^}]*)\}\s*from\s*['"]@playwright\/test['"]/gu;
const exportedConst = /^export\s+const\s+test\b/mu;
const exportList = /^export\s*\{(?<names>[^}]*)\}(?!\s*from\b)/gmu;

// an oxlint plugin has no parser, so this reads the top-level forms of the module as text
function isExportedExtendedTest(code) {
  const bases = new Set(
    code.matchAll(playwrightImport).flatMap((match) => collectTestAliases(match.groups.names)),
  );
  const locals = [
    ...(exportedConst.test(code) ? ['test'] : []),
    ...code.matchAll(exportList).flatMap((match) => collectExportedLocals(match.groups.names)),
  ];

  return locals.some((local) => isExtendedFrom(code, local, bases));
}

function collectTestAliases(list) {
  return list
    .split(',')
    .map((specifier) => specifier.trim().split(/\s+as\s+/u))
    .filter((names) => names[0] === 'test')
    .map((names) => names.at(-1));
}

function collectExportedLocals(list) {
  return list
    .split(',')
    .map((specifier) => specifier.trim())
    .filter((specifier) => !/^type\s/u.test(specifier))
    .map((specifier) => specifier.split(/\s+as\s+/u))
    .filter((names) => names.at(-1) === 'test')
    .map((names) => names[0]);
}

function isExtendedFrom(code, local, bases) {
  if (!/^\w+$/u.test(local)) {
    return false;
  }

  const declaration = new RegExp(
    `^(?:export\\s+)?const\\s+${local}\\b\\s*(?::[^=]+)?=\\s*(?<base>\\w+)\\s*\\.extend\\s*(?:<[^(]*>)?\\s*\\(`,
    'mu',
  );
  const base = declaration.exec(code)?.groups.base;

  return base !== undefined && bases.has(base);
}
