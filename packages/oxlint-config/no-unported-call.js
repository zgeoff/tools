import { basename, sep } from 'node:path';
import collectGlobalReads from './collect-global-reads.js';
import findStaticKey from './find-static-key.js';
import getImportedName from './get-imported-name.js';
import isInTestUtils from './is-in-test-utils.js';
import resolveRepoPath from './resolve-repo-path.js';
import resolveRepoRoot from './resolve-repo-root.js';
import resolveSuiteDirectory from './resolve-suite-directory.js';

const judgedFolders = new Set(['apps', 'services']);

const spawnNames = new Set(['$', 'spawn', 'spawnSync']);

const noUnportedCall = {
  meta: {
    type: 'problem',
    messages: {
      now: 'Take the time from the clock passed in as a dependency, such as `deps.clock.now()`. Only an adapter or the composition root reads the system clock.',
      newDate:
        'Build the date from the clock passed in as a dependency, such as `new Date(deps.clock.now())`. Only an adapter or the composition root reads the system clock.',
      fetch:
        'Call the outside system through its port, such as `deps.forge.readIssue(number)`, and make the request in an adapter under `adapters/` whose factory takes `fetch`. Only the composition root (`src/main.ts` or `src/start-*.ts` of an app or a service) reads the global `fetch`, to pass it in.',
      spawn:
        'Run the subprocess through its port, such as `deps.git.runCommand(args)`, implemented by an adapter under `adapters/` that calls `Bun.spawn`. Only an adapter or the composition root starts a subprocess.',
    },
    schema: [],
  },
  create(context) {
    const filename = context.filename;
    const segments = resolveRepoPath(filename, context.cwd).split(sep);

    if (!judgedFolders.has(segments[0]) || isExempt(context, segments)) {
      return {};
    }

    return {
      ImportDeclaration(node) {
        if (node.source.value !== 'bun' || node.importKind === 'type') {
          return;
        }

        for (const specifier of node.specifiers) {
          if (
            specifier.type === 'ImportSpecifier' &&
            specifier.importKind !== 'type' &&
            spawnNames.has(getImportedName(specifier))
          ) {
            context.report({ node: specifier, messageId: 'spawn' });
          }
        }
      },
      'Program:exit'(program) {
        for (const read of collectGlobalReads(context, program, ['Bun', 'Date', 'fetch'])) {
          emitReadReport(context, read);
        }
      },
    };
  },
};

export default noUnportedCall;

const entryFileName = /^(?:main|start-[^.]+)\.tsx?$/u;

const testFileName = /\.test\.tsx?$/u;

function isExempt(context, segments) {
  const name = basename(context.filename);

  if (testFileName.test(name) || isInTestUtils(segments.join(sep))) {
    return true;
  }

  if (segments.length === 4 && segments[2] === 'src' && entryFileName.test(name)) {
    return true;
  }

  const root = resolveRepoRoot(context.filename) ?? context.cwd;

  return resolveSuiteDirectory(root, context.filename) !== null;
}

function emitReadReport(context, read) {
  if (read.name === 'fetch') {
    context.report({ node: read.node, messageId: 'fetch' });

    return;
  }

  const parent = read.node.parent;

  if (read.name === 'Date' && isConstructedEmpty(parent, read.node)) {
    context.report({ node: parent, messageId: 'newDate' });

    return;
  }

  const keyNames = read.name === 'Date' ? new Set(['now']) : spawnNames;
  const node = findKeyRead(parent, read.node, keyNames);

  if (node !== null) {
    context.report({ node, messageId: read.name === 'Date' ? 'now' : 'spawn' });
  }
}

// `Date()` returns the current time whatever its arguments, and `new Date` with none reads it too
function isConstructedEmpty(parent, object) {
  if (parent.type === 'CallExpression' && parent.callee === object) {
    return true;
  }

  return (
    parent.type === 'NewExpression' && parent.callee === object && parent.arguments.length === 0
  );
}

function findKeyRead(parent, object, keyNames) {
  if (parent.type === 'MemberExpression' && parent.object === object) {
    return keyNames.has(findStaticKey(parent)) ? parent : null;
  }

  const pattern = findDestructuringPattern(parent, object);

  if (pattern?.type !== 'ObjectPattern') {
    return null;
  }

  return (
    pattern.properties.find(
      (property) => property.type === 'Property' && keyNames.has(findPropertyKey(property)),
    ) ?? null
  );
}

function findDestructuringPattern(parent, object) {
  if (parent.type === 'VariableDeclarator' && parent.init === object) {
    return parent.id;
  }

  if (parent.type === 'AssignmentExpression' && parent.right === object) {
    return parent.left;
  }

  return null;
}

function findPropertyKey(property) {
  if (property.key.type === 'Literal') {
    return String(property.key.value);
  }

  return property.computed ? null : property.key.name;
}
