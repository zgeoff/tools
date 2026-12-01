import { relative } from 'node:path';
import findFunctionName from './find-function-name.js';
import isInTestUtils from './is-in-test-utils.js';
import isVerbMatch from './is-verb-match.js';
import probeTestKit from './probe-test-kit.js';
import resolveRepoRoot from './resolve-repo-root.js';

const exemptHint =
  'When a library fixes this name, add it to the `exemptNames` option of zgeoff/function-verb.';

const functionVerb = {
  meta: {
    type: 'suggestion',
    messages: {
      bannedVerb: `'{{name}}' starts with the banned verb '{{verb}}' — use \`{{replacement}}\`. ${exemptHint}`,
      vagueVerb: `'{{name}}' starts with the banned verb '{{verb}}' — name what the function does. ${
        exemptHint
      }`,
      bareTemplate: `'{{name}}' is a bare prefix — add what it applies to, as in \`{{name}}Thing\`. ${
        exemptHint
      }`,
      seedOutsideTestUtils: `'{{name}}' starts with 'seed', which only test code in a \`test-utils\` folder or a test kit package (a package named \`testing\` or \`@<scope>/testing\`) may use — move the seed to the package's \`src/test-utils/\`, or name what the function does. ${
        exemptHint
      }`,
    },
    schema: [
      {
        type: 'object',
        properties: {
          exemptNames: { type: 'array', items: { type: 'string' }, uniqueItems: true },
        },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const exemptNames = new Set(context.options[0]?.exemptNames);

    let seedAllowed;

    // a file with several seeds checks the disk once
    const probeSeedAllowed = () => {
      seedAllowed ??= probeTestCode(context);

      return seedAllowed;
    };

    const checkFunction = (node) => {
      const id = findFunctionName(node);
      const report =
        id === null || isLibraryHandler(id)
          ? null
          : planReport(id.name, exemptNames, probeSeedAllowed);

      if (report !== null) {
        context.report({ node: id, messageId: report.messageId, data: report.data });
      }
    };

    return {
      FunctionDeclaration: checkFunction,
      FunctionExpression: checkFunction,
      ArrowFunctionExpression: checkFunction,
    };
  },
};

export default functionVerb;

function probeTestCode(context) {
  const root = resolveRepoRoot(context.physicalFilename);

  if (isInTestUtils(relative(root ?? context.cwd, context.physicalFilename))) {
    return true;
  }

  return probeTestKit(context.physicalFilename, root);
}

// `Bun.serve`, oRPC's `RPCLink` and fetch adapters take their request handler under the key `fetch`
function isLibraryHandler(id) {
  return (
    id.name === 'fetch' &&
    id.parent.type === 'Property' &&
    id.parent.parent.type === 'ObjectExpression'
  );
}

const suffixRequiredVerbs = new Set(['to', 'with', 'make', 'use', 'on']);

function planReport(name, exemptNames, probeSeedAllowed) {
  if (exemptNames.has(name) || !/^[a-z]/u.test(name)) {
    return null;
  }

  if (isVerbMatch(name, 'seed') && !probeSeedAllowed()) {
    return { messageId: 'seedOutsideTestUtils', data: { name } };
  }

  if (suffixRequiredVerbs.has(name)) {
    return { messageId: 'bareTemplate', data: { name } };
  }

  const banned = findBannedVerb(name);

  if (banned === null) {
    return null;
  }

  if (banned.replacement === null) {
    return { messageId: 'vagueVerb', data: { name, verb: banned.verb } };
  }

  return {
    messageId: 'bannedVerb',
    data: { name, verb: banned.verb, replacement: banned.replacement },
  };
}

const bannedVerbs = new Map([
  ['process', null],
  ['manage', null],
  ['do', null],
  ['perform', null],
  ['execute', 'run'],
  ['compute', 'build'],
  ['fetch', 'read'],
  ['save', 'write'],
  ['store', 'write'],
  ['delete', 'remove'],
  ['search', 'find'],
  ['lookup', 'find'],
]);

function findBannedVerb(name) {
  for (const [verb, replacement] of bannedVerbs) {
    if (isVerbMatch(name, verb)) {
      return { verb, replacement };
    }
  }

  return name === 'handle' ? { verb: 'handle', replacement: null } : null;
}
