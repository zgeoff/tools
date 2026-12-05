import { sep } from 'node:path';
import collectGlobalReads from './collect-global-reads.js';
import resolveRepoPath from './resolve-repo-path.js';

const domainFolders = new Set(['modules', 'libs']);

const ioGlobals = ['Bun', 'Date', 'fetch', 'process'];

const declarationFileName = /\.d\.[cm]?ts$/u;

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
        'Take the setting, environment value or argument as a parameter, and return an outcome that the entry point turns into an exit code. Only the entry point of an app or a service reads `process` or calls `process.exit`. A module or a lib does no I/O.',
      Date: 'Take the current time from the clock passed in as a dependency, such as `deps.clock.now()`, as epoch milliseconds. Format or split a time you already hold with `Intl.DateTimeFormat` or a date library. Only an adapter or the composition root reads the system clock.',
    },
    schema: [],
  },
  create(context) {
    const [folder] = resolveRepoPath(context.filename, context.cwd).split(sep);

    if (!domainFolders.has(folder) || declarationFileName.test(context.filename)) {
      return {};
    }

    return {
      ImportDeclaration(node) {
        if (node.importKind !== 'type' && !isTypeOnlySpecifierList(node.specifiers)) {
          emitModuleReport(context, node.source);
        }
      },
      ExportNamedDeclaration(node) {
        if (
          node.source !== null &&
          node.exportKind !== 'type' &&
          !isTypeOnlySpecifierList(node.specifiers)
        ) {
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
      TSImportEqualsDeclaration(node) {
        if (
          node.importKind !== 'type' &&
          node.moduleReference.type === 'TSExternalModuleReference'
        ) {
          emitModuleReport(context, node.moduleReference.expression);
        }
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
      (specifier) => specifier.importKind === 'type' || specifier.exportKind === 'type',
    )
  );
}

function emitModuleReport(context, source) {
  const specifier = findStaticText(source);

  if (specifier !== null && isIOModule(specifier)) {
    context.report({ node: source, messageId: 'module', data: { module: specifier } });
  }
}

function findStaticText(node) {
  if (node.type === 'Literal' && typeof node.value === 'string') {
    return node.value;
  }

  if (node.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return node.quasis[0].value.cooked;
  }

  return null;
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
  'perf_hooks',
  'process',
  'readline',
  'readline/promises',
  'repl',
  'tls',
  'trace_events',
  'v8',
  'wasi',
  'worker_threads',
]);

// `sqlite` with no prefix names an npm package, not the builtin
const prefixOnlyModules = new Set(['node:sqlite']);

const bunModules = new Set(['bun', 'bun:ffi', 'bun:sqlite']);

function isIOModule(specifier) {
  return (
    bunModules.has(specifier) ||
    prefixOnlyModules.has(specifier) ||
    ioModules.has(specifier.replace(/^node:/u, ''))
  );
}
