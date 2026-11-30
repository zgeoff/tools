import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import lockedRules from './locked-rules.js';
import resolveRepoRoot from './resolve-repo-root.js';
import stdHelperPaths from './std-helper-paths.js';

// a report on one file per repo shows once per run, and an editor's
// language server keeps it on that file across edits
const anchorFiles = new Map();

const noCommentRuleOverride = {
  meta: {
    type: 'problem',
    messages: {
      override:
        '{{config}} sets {{rule}}. Delete the setting: every repo runs {{rule}} as @zgeoff/oxlint-config ships it.',
    },
    schema: [],
  },
  create(context) {
    const root = resolveRepoRoot(context.filename);

    if (root === null) {
      return {};
    }

    if (!anchorFiles.has(root)) {
      anchorFiles.set(root, context.filename);
    }

    if (anchorFiles.get(root) !== context.filename) {
      return {};
    }

    return {
      Program(node) {
        for (const override of loadOverrides(root)) {
          context.report({ node, messageId: 'override', data: override });
        }
      },
    };
  },
};

export default noCommentRuleOverride;

const configPattern = /^\.oxlintrc(?:\.[\w-]+)*\.jsonc?$/u;

const skippedFolders = new Set(['node_modules', '.git', '.worktrees']);

// oxlint reads a rule under any plugin prefix, such as
// `@typescript-eslint/consistent-type-assertions`, or under its bare name
const lockedKeyPattern = new RegExp(`^(?:[^/\\s]+/)?(?:${lockedRules.join('|')})$`, 'u');

function loadOverrides(root, folder = root) {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) {
      return skippedFolders.has(entry.name) ? [] : loadOverrides(root, join(folder, entry.name));
    }

    if (!configPattern.test(entry.name)) {
      return [];
    }

    const path = join(folder, entry.name);
    const keys = new Set(
      readConfigRuleKeys(readConfig(path), probeToolsRepo(root)).filter((key) =>
        lockedKeyPattern.test(key),
      ),
    );

    return [...keys].map((rule) => ({ config: relative(root, path), rule }));
  });
}

// oxlint reads the rules of the config root and of each override, and no `rules` key deeper, such as
// one under `settings`
function readConfigRuleKeys(config, isHelperRepo) {
  if (!isObject(config)) {
    return [];
  }

  const overrides = Array.isArray(config.overrides) ? config.overrides.filter(isObject) : [];

  return [
    ...readRuleKeys(config.rules, false),
    ...overrides.flatMap((override) =>
      readRuleKeys(override.rules, isHelperRepo && isStdHelperFiles(override.files)),
    ),
  ];
}

function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// the one switch-off a repo may keep: the tools repo turns the assertion rule off for the files of
// @zgeoff/std that hold the typed helpers
const helperRule = 'typescript/consistent-type-assertions';

function readRuleKeys(rules, isHelperOverride) {
  if (!isObject(rules)) {
    return [];
  }

  return Object.entries(rules)
    .filter(([rule, setting]) => !(isHelperOverride && rule === helperRule && setting === 'off'))
    .map(([rule]) => rule);
}

function isStdHelperFiles(files) {
  return (
    Array.isArray(files) &&
    files.length > 0 &&
    files.every((file) => typeof file === 'string' && stdHelperPaths.includes(file))
  );
}

// the keys are read from the parsed config, so an escaped key such as `\u0074ypescript/…` counts
function readConfig(path) {
  try {
    return JSON.parse(buildCleanText(readFileSync(path, 'utf8')));
  } catch {
    return null;
  }
}

// drops the comments, then the trailing commas that oxlint accepts and JSON does not; a comment
// between a comma and its bracket hides the comma from a one-pass strip
function buildCleanText(text) {
  const withoutComments = stripOutsideStrings(text, /\/\/[^\n]*|\/\*[\s\S]*?\*\//gu);

  return stripOutsideStrings(withoutComments, /,(?=\s*[}\]])/gu);
}

function stripOutsideStrings(text, pattern) {
  return text.replaceAll(
    new RegExp(String.raw`(?<string>"(?:\\.|[^"\\])*")|${pattern.source}`, 'gu'),
    (...match) => match.at(-1).string ?? '',
  );
}

function probeToolsRepo(root) {
  return (
    readManifestName(join(root, 'package.json')) === 'tools' &&
    readManifestName(join(root, 'packages', 'std', 'package.json')) === '@zgeoff/std'
  );
}

function readManifestName(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8')).name;
  } catch {
    return null;
  }
}
