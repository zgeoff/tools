import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import benchShape from './bench-shape.js';
import buildMaxTestTimeout from './build-max-test-timeout.js';
import buildSeedOnly from './build-seed-only.js';
import buildTestBesideModule from './build-test-beside-module.js';
import featureFolders from './feature-folders.js';
import fileNamedForExport from './file-named-for-export.js';
import functionVerb from './function-verb.js';
import importZones from './import-zones.js';
import maxConsecutiveLineComments from './max-consecutive-line-comments.js';
import moduleOrder from './module-order.js';
import noAbbreviatedNames from './no-abbreviated-names.js';
import noClass from './no-class.js';
import noCommentRuleOverride from './no-comment-rule-override.js';
import noDestructuredParams from './no-destructured-params.js';
import noDomainIO from './no-domain-io.js';
import noFileSnapshot from './no-file-snapshot.js';
import noHiddenCast from './no-hidden-cast.js';
import noJSDoc from './no-jsdoc.js';
import noRequire from './no-require.js';
import noRestrictedWords from './no-restricted-words.js';
import noRuleDisable from './no-rule-disable.js';
import noTestSleep from './no-test-sleep.js';
import noThenRejectionHandler from './no-then-rejection-handler.js';
import noUnknownOverload from './no-unknown-overload.js';
import noUnportedCall from './no-unported-call.js';
import noVoidMatcher from './no-void-matcher.js';
import readFolderSources from './read-folder-sources.js';
import readRigLanes from './read-rig-lanes.js';
import resolveFromParent from './resolve-from-parent.js';
import resolveRepoRoot from './resolve-repo-root.js';
import setupTestOnly from './setup-test-only.js';
import testBesideSeed from './test-beside-seed.js';
import testShape from './test-shape.js';
import useTestingKit from './use-testing-kit.js';
import verbContract from './verb-contract.js';

// A repo with a rig.config.ts takes its lane limits from it, read once when oxlint loads the plugin.
const rigLanes = await readRigLanes(process.cwd(), {
  resolveRepoRoot,
  probeFile: existsSync,
  importModule: (url) => import(url),

  // The parser comes from the @zgeoff/rig that the repo's rig.config.ts imports, so both read one
  // version of the resolved table. A bare import would resolve from this package's folder instead.
  resolveRepoRig: (root) =>
    resolveFromParent('@zgeoff/rig', pathToFileURL(join(root, 'package.json')).href),
});

const plugin = {
  meta: { name: 'zgeoff' },
  rules: {
    'no-top-level-arrow': buildBanRule(
      'problem',
      'Declare top-level functions with the `function` keyword instead of assigning an arrow function.',
      [
        "Program > VariableDeclaration > VariableDeclarator[init.type='ArrowFunctionExpression']",
        "Program > ExportNamedDeclaration > VariableDeclaration > VariableDeclarator[init.type='ArrowFunctionExpression']",
        'Program > ExportDefaultDeclaration > ArrowFunctionExpression',
        "Program > ExpressionStatement > AssignmentExpression[right.type='ArrowFunctionExpression']",
      ],
    ),
    'no-nested-function-declaration': buildBanRule(
      'problem',
      'Use an arrow function here; reserve the `function` keyword for top-level declarations.',
      [
        'FunctionDeclaration:not(Program > FunctionDeclaration):not(Program > ExportNamedDeclaration > FunctionDeclaration):not(Program > ExportDefaultDeclaration > FunctionDeclaration)',
      ],
    ),
    'no-bare-named-exports': buildBanRule(
      'problem',
      'Export declarations inline instead of listing names in `export { ... }`.',
      ['ExportNamedDeclaration[specifiers.length>0][declaration=null][source=null]'],
    ),
    'no-inline-param-object-types': buildBanRule(
      'problem',
      'Give this parameter a named interface or type alias instead of an inline object-literal type.',
      [
        ':matches(FunctionDeclaration, FunctionExpression, ArrowFunctionExpression, TSDeclareFunction, TSFunctionType) > Identifier.params > TSTypeAnnotation > TSTypeLiteral',
        'TSMethodSignature > Identifier.params > TSTypeAnnotation > TSTypeLiteral',
      ],
    ),
    'no-destructured-params': noDestructuredParams,
    'no-pick-destructuring': buildBanRule(
      'suggestion',
      'Use direct member access; destructure an object only with a rest element to omit properties.',
      ['VariableDeclarator > ObjectPattern:not(:has(> RestElement))'],
    ),
    'no-ternary-args': buildBanRule(
      'suggestion',
      'Extract this ternary to a named const instead of passing it as an argument.',
      [
        'CallExpression > ConditionalExpression.arguments',
        'NewExpression > ConditionalExpression.arguments',
      ],
    ),
    'no-await-args': buildBanRule(
      'suggestion',
      'Await into a named const instead of awaiting inside an argument list.',
      ['CallExpression > AwaitExpression.arguments', 'NewExpression > AwaitExpression.arguments'],
    ),
    'no-await-in-condition': buildBanRule(
      'suggestion',
      'Await into a named const before the statement instead of inside a control-flow condition.',
      [
        ':matches(IfStatement, WhileStatement, DoWhileStatement, ForStatement, ConditionalExpression) > AwaitExpression.test',
        'SwitchStatement > AwaitExpression.discriminant',
      ],
    ),
    'no-await-in-logical': buildBanRule(
      'suggestion',
      'Await into a named const instead of chaining it after a && / || / ?? operator.',
      ['LogicalExpression > AwaitExpression'],
    ),
    'no-switch': buildBanRule(
      'problem',
      'Branch with match(...).exhaustive() from ts-pattern, never switch.',
      ['SwitchStatement'],
    ),
    'no-class': noClass,
    'no-hidden-cast': noHiddenCast,
    'no-unknown-overload': noUnknownOverload,
    'no-jsdoc': noJSDoc,
    'max-consecutive-line-comments': maxConsecutiveLineComments,
    'no-comment-rule-override': noCommentRuleOverride,
    'no-rule-disable': noRuleDisable,
    'function-verb': functionVerb,
    'verb-contract': verbContract,
    'module-order': moduleOrder,
    'no-restricted-words': noRestrictedWords,
    'no-abbreviated-names': noAbbreviatedNames,
    'test-beside-module': buildTestBesideModule(rigLanes),
    'no-file-snapshot': noFileSnapshot,
    'setup-test-only': setupTestOnly,
    'max-test-timeout': buildMaxTestTimeout(resolveRepoRoot, rigLanes),
    'no-test-sleep': noTestSleep,
    'no-then-rejection-handler': noThenRejectionHandler,
    'no-void-matcher': noVoidMatcher,
    'use-testing-kit': useTestingKit,
    'no-require': noRequire,
    'no-domain-io': noDomainIO,
    'no-unported-call': noUnportedCall,
    'test-shape': testShape,
    'import-zones': importZones,
    'feature-folders': featureFolders,
    'seed-only': buildSeedOnly(readFolderSources),
    'test-beside-seed': testBesideSeed,
    'file-named-for-export': fileNamedForExport,
    'bench-shape': benchShape,
  },
};

export default plugin;

function buildBanRule(type, message, selectors) {
  return {
    meta: { type, messages: { banned: message }, schema: [] },
    create(context) {
      const entries = selectors.map((selector) => [
        selector,
        (node) => context.report({ node, messageId: 'banned' }),
      ]);

      return Object.fromEntries(entries);
    },
  };
}
