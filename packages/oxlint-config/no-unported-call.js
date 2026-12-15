import { basename, sep } from 'node:path';
import collectGlobalReads from './collect-global-reads.js';
import findPropertyKey from './find-property-key.js';
import findStaticKey from './find-static-key.js';
import findStaticText from './find-static-text.js';
import getExportedLocalName from './get-exported-local-name.js';
import getImportedName from './get-imported-name.js';
import isTestPath from './is-test-path.js';
import makeGlobMatcher from './make-glob-matcher.js';
import resolveRepoPath from './resolve-repo-path.js';
import resolveRepoRoot from './resolve-repo-root.js';
import resolveSuiteDirectory from './resolve-suite-directory.js';
import skipTypeWrappers from './skip-type-wrappers.js';

const judgedFolders = new Set(['apps', 'services', 'plugins']);

const spawnNames = new Set(['$', 'spawn', 'spawnSync']);

const noUnportedCall = {
  meta: {
    type: 'problem',
    messages: {
      now: 'Take the time from the clock passed in as a dependency, such as `deps.clock.now()`. Only an adapter or the composition root reads the system clock.',
      newDate:
        'Build the date from the clock passed in as a dependency, such as `new Date(deps.clock.now())`. Only an adapter or the composition root reads the system clock.',
      dateCall:
        'Format the time from the clock passed in as a dependency, such as `new Date(deps.clock.now()).toString()`. Only an adapter or the composition root reads the system clock.',
      fetch:
        'Call the outside system through its port, such as `deps.forge.readIssue(number)`, and make the request in an adapter under `adapters/` whose factory takes `fetch`. Only the composition root (`src/main.ts` or `src/start-*.ts` of an app or a service, `src/index.ts` of a plugin) reads the global `fetch`, to pass it in.',
      spawn:
        'Run the subprocess through its port, such as `deps.git.runCommand(args)`, implemented by an adapter under `adapters/` that calls `Bun.spawn`. Only an adapter or the composition root starts a subprocess.',
    },
    schema: [
      {
        type: 'object',
        properties: {
          ignore: { type: 'array', items: { type: 'string', minLength: 1 } },
        },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const filename = context.filename;
    const segments = resolveRepoPath(filename, context.cwd).split(sep);
    const isIgnored = makeGlobMatcher(context.options[0]?.ignore ?? []);

    if (
      !judgedFolders.has(segments[0]) ||
      isIgnored(segments.join('/')) ||
      isExempt(context, segments)
    ) {
      return {};
    }

    return {
      ImportDeclaration(node) {
        if (node.source.value === 'bun' && node.importKind !== 'type') {
          emitBunImportReports(context, node);
        }
      },
      ExportNamedDeclaration(node) {
        if (node.source?.value !== 'bun' || node.exportKind === 'type') {
          return;
        }

        for (const specifier of node.specifiers) {
          if (specifier.exportKind !== 'type' && spawnNames.has(getExportedLocalName(specifier))) {
            context.report({ node: specifier, messageId: 'spawn' });
          }
        }
      },
      ExportAllDeclaration(node) {
        if (node.source.value === 'bun' && node.exportKind !== 'type') {
          context.report({ node, messageId: 'spawn' });
        }
      },
      ImportExpression(node) {
        if (findStaticText(node.source) !== 'bun') {
          return;
        }

        const result = node.parent.type === 'AwaitExpression' ? node.parent : node;
        const read = findKeyRead(result.parent, result, spawnNames);

        if (read !== null) {
          context.report({ node: read, messageId: 'spawn' });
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

function isExempt(context, segments) {
  const name = basename(context.filename);

  if (isTestPath(segments.join(sep))) {
    return true;
  }

  if (segments[0] === 'plugins') {
    if (segments.length === 4 && segments[2] === 'src' && name === 'index.ts') {
      return true;
    }
  } else if (segments.length === 4 && segments[2] === 'src' && entryFileName.test(name)) {
    return true;
  }

  const root = resolveRepoRoot(context.filename) ?? context.cwd;

  return resolveSuiteDirectory(root, context.filename) !== null;
}

function emitBunImportReports(context, node) {
  for (const specifier of node.specifiers) {
    if (specifier.type === 'ImportSpecifier') {
      if (specifier.importKind !== 'type' && spawnNames.has(getImportedName(specifier))) {
        context.report({ node: specifier, messageId: 'spawn' });
      }

      continue;
    }

    // a default import of `bun` is the same object as its namespace
    for (const variable of context.sourceCode.getDeclaredVariables(specifier)) {
      for (const reference of variable.references) {
        const object = skipTypeWrappers(reference.identifier);
        const read = findKeyRead(object.parent, object, spawnNames);

        if (read !== null) {
          context.report({ node: read, messageId: 'spawn' });
        }
      }
    }
  }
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

function emitReadReport(context, read) {
  if (read.name === 'fetch') {
    context.report({ node: read.node, messageId: 'fetch' });

    return;
  }

  const object = skipTypeWrappers(read.node);
  const parent = object.parent;

  if (read.name === 'Date' && parent.type === 'CallExpression' && parent.callee === object) {
    context.report({ node: parent, messageId: 'dateCall' });

    return;
  }

  if (
    read.name === 'Date' &&
    parent.type === 'NewExpression' &&
    parent.callee === object &&
    parent.arguments.every((argument) => argument.type === 'SpreadElement')
  ) {
    context.report({ node: parent, messageId: 'newDate' });

    return;
  }

  const keyNames = read.name === 'Date' ? new Set(['now']) : spawnNames;
  const node = findKeyRead(parent, object, keyNames);

  if (node !== null) {
    context.report({ node, messageId: read.name === 'Date' ? 'now' : 'spawn' });
  }
}
