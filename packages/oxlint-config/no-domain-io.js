import { sep } from 'node:path';
import collectGlobalReads from './collect-global-reads.js';
import resolveRepoPath from './resolve-repo-path.js';

const domainFolders = new Set(['modules', 'libs']);

const ioGlobals = ['Bun', 'Date', 'fetch', 'process'];

const noDomainIO = {
  meta: {
    type: 'problem',
    messages: {
      module:
        'Reach `{{module}}` through a port: declare an interface for the work in this module, implement it with `{{module}}` in an adapter under `adapters/`, and take the adapter as a dependency that the composition root passes in. A module or a lib does no I/O.',
      fetch:
        'Call the outside system through a port: declare an interface for the call in this module, implement it in an adapter under `adapters/` whose factory takes `fetch`, and take the adapter as a dependency that the composition root passes in. A module or a lib does no I/O.',
      Bun: 'Reach files, subprocesses and the network through a port that an adapter under `adapters/` implements, taken as a dependency, and take a pure helper from a library instead of `Bun`. A module or a lib does no I/O.',
      process:
        'Take the setting, environment value or argument as a parameter: only the entry point of an app or a service reads `process`, and passes the values in. A module or a lib does no I/O.',
      Date: 'Take the time from the clock passed in as a dependency, such as `deps.clock.now()`, as epoch milliseconds, and format it with `Intl.DateTimeFormat`. Only an adapter or the composition root reads the system clock.',
    },
    schema: [],
  },
  create(context) {
    const [folder] = resolveRepoPath(context.filename, context.cwd).split(sep);

    if (!domainFolders.has(folder)) {
      return {};
    }

    return {
      ImportDeclaration(node) {
        if (node.importKind !== 'type' && !isTypeOnlySpecifierList(node.specifiers)) {
          emitModuleReport(context, node.source);
        }
      },
      ExportNamedDeclaration(node) {
        if (node.source !== null && node.exportKind !== 'type') {
          emitModuleReport(context, node.source);
        }
      },
      ExportAllDeclaration(node) {
        if (node.exportKind !== 'type') {
          emitModuleReport(context, node.source);
        }
      },
      ImportExpression(node) {
        emitModuleReport(context, node.source);
      },
      'Program:exit'(program) {
        for (const read of collectGlobalReads(context, program, ioGlobals)) {
          context.report({ node: read.node, messageId: read.name });
        }
      },
    };
  },
};

export default noDomainIO;

function isTypeOnlySpecifierList(specifiers) {
  return (
    specifiers.length > 0 &&
    specifiers.every(
      (specifier) => specifier.type === 'ImportSpecifier' && specifier.importKind === 'type',
    )
  );
}

function emitModuleReport(context, source) {
  if (source.type !== 'Literal' || typeof source.value !== 'string') {
    return;
  }

  if (isIOModule(source.value)) {
    context.report({ node: source, messageId: 'module', data: { module: source.value } });
  }
}

const ioModules = new Set([
  'child_process',
  'cluster',
  'dgram',
  'dns',
  'dns/promises',
  'fs',
  'fs/promises',
  'http',
  'http2',
  'https',
  'inspector',
  'inspector/promises',
  'net',
  'os',
  'process',
  'readline',
  'readline/promises',
  'repl',
  'sqlite',
  'tls',
  'worker_threads',
]);

const bunModules = new Set(['bun', 'bun:ffi', 'bun:sqlite']);

function isIOModule(specifier) {
  return bunModules.has(specifier) || ioModules.has(specifier.replace(/^node:/u, ''));
}
