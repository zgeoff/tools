import { readdirSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import buildLaneLimits from './build-lane-limits.js';
import isStoryboardSuite from './is-storyboard-suite.js';
import resolveRepoRoot from './resolve-repo-root.js';
import resolveSuiteDirectory from './resolve-suite-directory.js';

const testFilePattern = /^(?<base>.+)\.test\.tsx?$/u;

export default function buildTestBesideModule(rigLanes) {
  return {
    meta: {
      type: 'problem',
      messages: {
        missing:
          'Move this test beside the module it tests: no `{{name}}.<ext>` sits in this directory. A test that runs the built program belongs in `e2e/` of the package that builds it, an evaluation in `evals/` of the package whose code it scores, and a test of the repo config files at the repo root.',
        rigLanes:
          'Declare lanes in rig.config.ts only: this repo has one, and the `lanes` option here would give the lanes a second source.',
      },
      schema: [
        {
          type: 'object',
          properties: {
            lanes: {
              anyOf: [
                { type: 'array', items: { type: 'string' } },
                { type: 'object', additionalProperties: { type: 'integer', minimum: 0 } },
              ],
            },
          },
          additionalProperties: false,
        },
      ],
    },
    create(context) {
      const lanes = rigLanes ?? buildLaneLimits(context.options[0]?.lanes);

      return {
        Program() {
          const start = context.sourceCode.ast.body[0]?.loc.start ?? { line: 1, column: 0 };

          if (rigLanes !== null && context.options[0]?.lanes !== undefined) {
            context.report({ loc: { start, end: start }, messageId: 'rigLanes' });
          }

          const filename = context.physicalFilename;
          const match = testFilePattern.exec(basename(filename));

          if (match === null) {
            return;
          }

          const root = resolveRepoRoot(filename) ?? context.cwd;

          if (resolveSuiteDirectory(root, filename) !== null) {
            return;
          }

          if (isStoryboardSuite(context.sourceCode.ast)) {
            return;
          }

          const name = toModuleName(match.groups.base, lanes);

          if (probeModuleSibling(dirname(filename), name) || isRepoFactTest(root, filename, name)) {
            return;
          }

          // anchor on the first statement, not offset 0, so a disable comment
          // at the top of the file sits before the report and covers it
          context.report({
            loc: { start, end: start },
            messageId: 'missing',
            data: { name },
          });
        },
      };
    },
  };
}

function toModuleName(base, lanes) {
  const dot = base.lastIndexOf('.');

  return dot > 0 && lanes.has(base.slice(dot + 1)) ? base.slice(0, dot) : base;
}

function probeModuleSibling(directory, name) {
  return readdirSync(directory).some((entry) => {
    const dot = entry.lastIndexOf('.');

    return (
      dot > 0 &&
      entry.slice(0, dot) === name &&
      !testFilePattern.test(entry) &&
      probeFile(join(directory, entry))
    );
  });
}

// follows a symlink, so a linked module counts as the file it points at
function probeFile(path) {
  return statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;
}

// a test at the repo root checks the repo's own config files, which no module beside it holds; a
// name with a dot left in it still needs its module, as chex test-layout says
function isRepoFactTest(root, filename, name) {
  return dirname(filename) === root && !name.includes('.');
}
