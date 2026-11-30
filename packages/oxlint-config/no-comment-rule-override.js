import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import lockedRules from './locked-rules.js';
import resolveRepoRoot from './resolve-repo-root.js';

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

const configPattern = /^\.oxlintrc(?:\.[\w-]+)?\.jsonc?$/u;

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
      collectRuleKeys(readConfig(path)).filter((key) => lockedKeyPattern.test(key)),
    );

    return [...keys].map((rule) => ({ config: relative(root, path), rule }));
  });
}

function collectRuleKeys(value) {
  if (Array.isArray(value)) {
    return value.flatMap((item) => collectRuleKeys(item));
  }

  if (typeof value !== 'object' || value === null) {
    return [];
  }

  return Object.entries(value).flatMap(([key, item]) =>
    key === 'rules' && typeof item === 'object' && item !== null && !Array.isArray(item)
      ? Object.keys(item)
      : collectRuleKeys(item),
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
