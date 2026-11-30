import { readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import buildCodeWithoutComments from './build-code-without-comments.js';
import readModuleExports from './read-module-exports.js';

const answers = new Map();

// answers whether the module at a relative specifier exports a `test` that it builds with
// `.extend(...)` on the `test` it imports from @playwright/test; the module is read from disk,
// with no TypeScript compiler, and the answer is cached per file path
export default function readPlaywrightTestExport(filename, specifier) {
  const file = readModuleFile(resolve(dirname(filename), specifier));

  if (file === null) {
    return false;
  }

  if (!answers.has(file)) {
    answers.set(file, probePlaywrightTestModule(file));
  }

  return answers.get(file);
}

const sourceExtensions = ['.ts', '.tsx', '.mts', '.js', '.jsx', '.mjs'];

// a `.js` specifier in TypeScript source names the `.ts` file beside it
function readModuleFile(base) {
  const stem = base.replace(/\.[cm]?js$/u, '');
  const candidates = [
    base,
    ...sourceExtensions.map((extension) => `${stem}${extension}`),
    ...sourceExtensions.map((extension) => `${base}${extension}`),
    ...sourceExtensions.map((extension) => join(base, `index${extension}`)),
  ];

  return candidates.find((candidate) => probeFile(candidate)) ?? null;
}

function probeFile(path) {
  return statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;
}

const playwrightImport = /\bimport\s*\{(?<names>[^}]*)\}\s*from\s*['"]@playwright\/test['"]/gu;
const extendedTest = /\b(?:const|let|var)\s+test\s*=\s*(?<base>\w+)\s*\.extend\b/gu;

function probePlaywrightTestModule(file) {
  const text = buildCodeWithoutComments(readFileSync(file, 'utf8'));
  const bases = new Set(text.matchAll(playwrightImport).flatMap((match) => readTestAliases(match)));

  return (
    readModuleExports(file).has('test') &&
    text.matchAll(extendedTest).some((match) => bases.has(match.groups.base))
  );
}

function readTestAliases(match) {
  return match.groups.names
    .split(',')
    .map((specifier) => specifier.trim().split(/\s+as\s+/u))
    .filter((names) => names[0] === 'test')
    .map((names) => names.at(-1));
}
