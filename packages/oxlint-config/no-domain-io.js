import { sep } from 'node:path';
import collectGlobalReads from './collect-global-reads.js';
import collectKeyReads from './collect-key-reads.js';
import findStaticText from './find-static-text.js';
import getExportedLocalName from './get-exported-local-name.js';
import getImportedName from './get-imported-name.js';
import isInTypeQuery from './is-in-type-query.js';
import isTestPath from './is-test-path.js';
import pickBunCategory from './pick-bun-category.js';
import resolveRepoPath from './resolve-repo-path.js';
import skipTypeWrappers from './skip-type-wrappers.js';

const domainFolders = new Set(['modules', 'libs']);

const ioGlobals = ['Bun', 'Date', 'fetch', 'process'];

const declarationFileName = /\.d\.[cm]?ts$/u;

const allowFix =
  "When this call reaches nothing outside the module, add it to the rule's `allow` option in `.oxlintrc.json`, with the reason.";

const noDomainIO = {
  meta: {
    type: 'problem',
    messages: {
      module: `Reach \`{{name}}\` through a port: declare an interface for the work in this module, implement it with \`{{name}}\` in an adapter under \`adapters/\`, and take the adapter as a dependency that the composition root passes in. ${allowFix}`,
      fetch: `Call the outside system through a port: declare an interface for the call in this module, implement it in an adapter under \`adapters/\` whose factory takes \`fetch\`, and take the adapter as a dependency that the composition root passes in. ${allowFix}`,
      bunIO: `\`{{name}}\` does I/O. Reach it through a port that an adapter under \`adapters/\` implements, taken as a dependency. ${allowFix}`,
      bunProcess: `\`{{name}}\` acts on the whole process. Call it from the entry point of an app or a service. ${allowFix}`,
      bunTime: `\`{{name}}\` uses the system clock. Take the time from the clock passed in as a dependency, such as \`deps.clock.now()\`, and wait or schedule through a port. ${allowFix}`,
      bunRandom: `\`{{name}}\` draws on system randomness. Take the ID or random value from the ID source passed in as a dependency, such as \`deps.ids.next()\`. ${allowFix}`,
      bunWhole: `\`{{name}}\` is used whole, so the rule can't tell which of its APIs runs. Read the member you need by name, such as \`Bun.hash\`, and reach I/O through a port that an adapter under \`adapters/\` implements. ${allowFix}`,
      process: `\`{{name}}\` reads the process. Take the setting, environment value or argument as a parameter, and return an outcome that the entry point turns into an exit code: only the entry point of an app or a service reads \`process\`. ${allowFix}`,
      date: `\`{{name}}\` can read the system clock. Take the current time from the clock passed in as a dependency, such as \`deps.clock.now()\`, as epoch milliseconds, and format a time you hold with \`Intl.DateTimeFormat\` or a date library. ${allowFix}`,
    },
    schema: [
      {
        type: 'object',
        properties: {
          allow: { type: 'array', items: { type: 'string', minLength: 1 }, uniqueItems: true },
        },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const repoPath = resolveRepoPath(context.filename, context.cwd);
    const [folder] = repoPath.split(sep);

    if (
      !domainFolders.has(folder) ||
      declarationFileName.test(context.filename) ||
      isTestPath(repoPath)
    ) {
      return {};
    }

    const allowed = new Set(context.options[0]?.allow);
    const bunBindings = new Set();
    const emit = (node, messageId, name) => {
      if (!allowed.has(name)) {
        context.report({ node, messageId, data: { name } });
      }
    };

    return {
      ImportDeclaration(node) {
        if (node.importKind === 'type' || isTypeOnlySpecifierList(node.specifiers)) {
          return;
        }

        if (node.source.value === 'bun') {
          emitBunImportReports(context, emit, node, bunBindings);

          return;
        }

        emitModuleReport(emit, node.source);
      },
      ExportNamedDeclaration(node) {
        if (node.source === null) {
          emitBunBindingExports(emit, node, bunBindings);

          return;
        }

        if (node.exportKind === 'type' || isTypeOnlySpecifierList(node.specifiers)) {
          return;
        }

        if (node.source.value !== 'bun') {
          emitModuleReport(emit, node.source);

          return;
        }

        for (const specifier of node.specifiers) {
          if (specifier.exportKind !== 'type') {
            emitBunKeyReport(emit, specifier, getExportedLocalName(specifier));
          }
        }
      },
      ExportAllDeclaration(node) {
        if (node.exportKind === 'type') {
          return;
        }

        if (node.source.value === 'bun') {
          emit(node, 'bunWhole', 'bun');

          return;
        }

        emitModuleReport(emit, node.source);
      },
      ImportExpression(node) {
        if (findStaticText(node.source) !== 'bun') {
          emitModuleReport(emit, node.source);

          return;
        }

        const promise = skipTypeWrappers(node);

        if (promise.parent.type === 'AwaitExpression') {
          emitBunObjectReports(emit, promise.parent, 'bun');
        } else {
          emit(node, 'bunWhole', 'bun');
        }
      },
      TSImportEqualsDeclaration(node) {
        if (
          node.importKind === 'type' ||
          node.moduleReference.type !== 'TSExternalModuleReference'
        ) {
          return;
        }

        if (findStaticText(node.moduleReference.expression) === 'bun') {
          bunBindings.add(node.id.name);
          emitBindingReports(context, emit, node);

          return;
        }

        emitModuleReport(emit, node.moduleReference.expression);
      },
      'Program:exit'(program) {
        for (const read of collectGlobalReads(context, program, ioGlobals)) {
          emitGlobalReport(emit, read);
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

function emitBunImportReports(context, emit, node, bunBindings) {
  for (const specifier of node.specifiers) {
    if (specifier.type === 'ImportSpecifier') {
      if (specifier.importKind !== 'type') {
        emitBunKeyReport(emit, specifier, getImportedName(specifier));
      }

      continue;
    }

    // a default import of `bun` is the same object as its namespace
    bunBindings.add(specifier.local.name);
    emitBindingReports(context, emit, specifier);
  }
}

const bunMessageIDs = {
  io: 'bunIO',
  process: 'bunProcess',
  time: 'bunTime',
  random: 'bunRandom',
};

function emitBunKeyReport(emit, node, key) {
  const category = pickBunCategory(key);

  if (category !== null) {
    emit(node, bunMessageIDs[category], `Bun.${key}`);
  }
}

function emitBindingReports(context, emit, node) {
  for (const variable of context.sourceCode.getDeclaredVariables(node)) {
    for (const reference of variable.references) {
      if (!reference.isTypeReference && !isInTypeQuery(reference.identifier)) {
        emitBunObjectReports(emit, reference.identifier, 'bun');
      }
    }
  }
}

function emitBunObjectReports(emit, node, wholeName) {
  for (const read of collectKeyReads(node)) {
    if (read.key === null) {
      emit(read.node, 'bunWhole', wholeName);
    } else {
      emitBunKeyReport(emit, read.node, read.key);
    }
  }
}

function emitModuleReport(emit, source) {
  const specifier = findStaticText(source);

  if (specifier !== null && isIOModule(specifier)) {
    emit(source, 'module', specifier);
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

function emitBunBindingExports(emit, node, bunBindings) {
  for (const specifier of node.specifiers) {
    if (specifier.exportKind !== 'type' && bunBindings.has(getExportedLocalName(specifier))) {
      emit(specifier, 'bunWhole', 'bun');
    }
  }
}

// `Date.parse` and `Date.UTC` compute from their arguments and read no clock
const pureDateKeys = new Set(['parse', 'UTC']);

function emitGlobalReport(emit, read) {
  if (read.name === 'fetch') {
    emit(read.node, 'fetch', 'fetch');

    return;
  }

  if (read.name === 'Bun') {
    emitBunObjectReports(emit, read.node, 'Bun');

    return;
  }

  if (read.name === 'Date' && isDateBuiltFromValue(read.node)) {
    return;
  }

  const messageID = read.name === 'Date' ? 'date' : 'process';

  for (const keyRead of collectKeyReads(read.node)) {
    if (read.name === 'Date' && pureDateKeys.has(keyRead.key)) {
      continue;
    }

    const name = keyRead.key === null ? read.name : `${read.name}.${keyRead.key}`;

    emit(keyRead.node, messageID, name);
  }
}

function isDateBuiltFromValue(node) {
  const callee = skipTypeWrappers(node);
  const parent = callee.parent;

  return (
    parent.type === 'NewExpression' &&
    parent.callee === callee &&
    parent.arguments.some((argument) => argument.type !== 'SpreadElement')
  );
}
