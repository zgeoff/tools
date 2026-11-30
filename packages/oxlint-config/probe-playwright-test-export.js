import { lstatSync, readFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { parseSync } from 'oxc-parser';
import getImportedName from './get-imported-name.js';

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
  const answer = text !== null && isExportedExtendedTest(parseSync(module.file, text).program);

  answers.set(module.file, { mtimeMs: module.mtimeMs, answer });

  return answer;
}

// a module past this size is no fixture module, and reading it would cost more than the lint run
const maxModuleBytes = 1_048_576;

function readModuleFile(base) {
  for (const candidate of buildCandidates(base)) {
    const stats = readStats(candidate);

    if (stats?.isFile() && stats.size <= maxModuleBytes) {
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

// lstat leaves a symlink out, since its target may sit outside the checkout; a path that is
// missing, too long or unreadable is no module, and must not stop the lint run
function readStats(path) {
  try {
    return lstatSync(path, { throwIfNoEntry: false }) ?? null;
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

function isExportedExtendedTest(program) {
  const bases = new Set();
  const extended = new Set();
  const exported = new Set();

  for (const statement of program.body) {
    collectPlaywrightAliases(statement, bases);
    collectExtendedNames(statement, bases, extended);
    collectExportedNames(statement, exported);
  }

  return [...exported].some((name) => extended.has(name));
}

function collectPlaywrightAliases(statement, bases) {
  if (
    statement.type !== 'ImportDeclaration' ||
    statement.importKind === 'type' ||
    statement.source.value !== '@playwright/test'
  ) {
    return;
  }

  for (const specifier of statement.specifiers) {
    if (
      specifier.type === 'ImportSpecifier' &&
      specifier.importKind !== 'type' &&
      getImportedName(specifier) === 'test'
    ) {
      bases.add(specifier.local.name);
    }
  }
}

function collectExtendedNames(statement, bases, extended) {
  const declaration =
    statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;

  if (declaration?.type !== 'VariableDeclaration' || declaration.kind !== 'const') {
    return;
  }

  for (const declarator of declaration.declarations) {
    if (declarator.id.type === 'Identifier' && isExtendOf(declarator.init, bases)) {
      extended.add(declarator.id.name);
    }
  }
}

function isExtendOf(expression, bases) {
  const call = toInnerExpression(expression);

  if (call?.type !== 'CallExpression') {
    return false;
  }

  const callee = toInnerExpression(call.callee);

  return (
    callee.type === 'MemberExpression' &&
    !callee.computed &&
    callee.property.name === 'extend' &&
    toInnerExpression(callee.object).type === 'Identifier' &&
    bases.has(toInnerExpression(callee.object).name)
  );
}

const wrapperTypes = new Set([
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSNonNullExpression',
  'TSTypeAssertion',
  'ParenthesizedExpression',
]);

function toInnerExpression(node) {
  return node !== null && wrapperTypes.has(node.type) ? toInnerExpression(node.expression) : node;
}

function collectExportedNames(statement, exported) {
  if (statement.type !== 'ExportNamedDeclaration' || statement.exportKind === 'type') {
    return;
  }

  if (statement.declaration?.type === 'VariableDeclaration') {
    for (const declarator of statement.declaration.declarations) {
      if (declarator.id.type === 'Identifier' && declarator.id.name === 'test') {
        exported.add('test');
      }
    }
  }

  if (statement.source !== null) {
    return;
  }

  for (const specifier of statement.specifiers) {
    if (specifier.exportKind !== 'type' && toModuleName(specifier.exported) === 'test') {
      exported.add(specifier.local.name);
    }
  }
}

function toModuleName(node) {
  return node.type === 'Identifier' ? node.name : node.value;
}
