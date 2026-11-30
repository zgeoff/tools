import { basename, posix } from 'node:path';
import { collectExtendsPaths } from './collect-extends-paths.ts';
import { collectLintOverrideFindings } from './collect-lint-override-findings.ts';
import { collectScriptConfigPaths } from './collect-script-config-paths.ts';
import { findLastEntry } from './find-last-entry.ts';
import type { JSONCTreeResult } from './parse-jsonc-tree.ts';
import { parseJSONCTree } from './parse-jsonc-tree.ts';
import { resolveTrackedPath } from './resolve-tracked-path.ts';
import type { ConfigReference, LintOverrideFinding, TrackedTree } from './types.ts';

export interface ConfigReport {
  readonly findings: LintOverrideFinding[];

  // The tracked files that the walk needs and `texts` lacks. The walk stops short at each of them,
  // so the caller reads them and calls again.
  readonly missing: string[];
}

const configPattern = /^\.?oxlintrc(?:\.[\w-]+)*\.jsonc?$/u;

// oxlint loads these configs in code, which chex cannot read.
const codeConfigNamePattern = /^oxlint\.config\.m?ts$/u;

// Walks every config that oxlint may read, as the files of HEAD. Each file is checked once, however
// many paths lead to it, and reported under the first of those paths in sorted order.
export function collectConfigReport(
  tree: Readonly<TrackedTree>,
  texts: ReadonlyMap<string, string>,
): ConfigReport {
  const missing = new Set<string>();

  const findings: LintOverrideFinding[] = [];

  const manifests = new Map<string, JSONCTreeResult>();

  for (const path of [...tree.files].filter((file) => basename(file) === 'package.json')) {
    const text = texts.get(path);

    if (text === undefined) {
      missing.add(path);
      continue;
    }

    const result = parseJSONCTree(text);

    manifests.set(path, result);

    if (!result.isValid) {
      findings.push({ path, message: unparseableMessage(result.reason) });
    }
  }

  const isToolsRepo =
    getManifestName(manifests, 'package.json') === 'tools' &&
    getManifestName(manifests, 'packages/std/package.json') === '@zgeoff/std';

  const scriptPaths = [...manifests].flatMap(([path, result]) =>
    result.isValid ? collectScriptConfigPaths(path, result.root) : [],
  );

  const discovered = [...tree.files, ...tree.links.keys()]
    .filter(
      (path) => configPattern.test(basename(path)) || codeConfigNamePattern.test(basename(path)),
    )
    .map((path) => ({ path, isOptional: false }));

  const walk = walkConfigs(tree, texts, [...discovered, ...scriptPaths]);

  for (const file of walk.missing) {
    missing.add(file);
  }

  for (const [file, labels] of walk.reached) {
    const path = labels.toSorted()[0] ?? file;

    findings.push(...collectFileFindings(path, file, walk.parsed.get(file), isToolsRepo));
  }

  findings.push(...walk.unreadable);

  return {
    findings: findings.toSorted(
      (left, right) => Number(left.path > right.path) - Number(left.path < right.path),
    ),
    missing: [...missing],
  };
}

function unparseableMessage(reason: string): string {
  return `chex cannot parse this file (${reason}), and oxlint may read it; commit the config as a plain \`.oxlintrc.json\` file that parses`;
}

function getManifestName(manifests: ReadonlyMap<string, JSONCTreeResult>, path: string): string {
  const result = manifests.get(path);

  const name =
    result?.isValid === true && result.root.kind === 'object'
      ? findLastEntry(result.root.entries, 'name')?.value
      : undefined;

  return name?.kind === 'literal' ? name.text : '';
}

interface Walk {
  readonly reached: ReadonlyMap<string, string[]>;
  readonly parsed: ReadonlyMap<string, JSONCTreeResult>;
  readonly unreadable: LintOverrideFinding[];
  readonly missing: string[];
}

const codeFilePattern = /\.[cm]?[jt]s$/u;

const unreadableMessage =
  'oxlint may read this config, but chex cannot read it from HEAD; commit the config as a plain `.oxlintrc.json` file that HEAD holds';

// Follows each path through its links, then the `extends` of each file it reaches.
function walkConfigs(
  tree: Readonly<TrackedTree>,
  texts: ReadonlyMap<string, string>,
  roots: readonly ConfigReference[],
): Walk {
  const reached = new Map<string, string[]>();
  const parsed = new Map<string, JSONCTreeResult>();
  const unreadable = new Map<string, LintOverrideFinding>();
  const missing = new Set<string>();
  const visited = new Set<string>();

  const pending = [...roots];

  for (let item = pending.pop(); item !== undefined; item = pending.pop()) {
    if (visited.has(item.path)) {
      continue;
    }

    visited.add(item.path);

    const label = posix.normalize(item.path);
    const file = resolveTrackedPath(item.path, tree);

    if (file === null) {
      if (!item.isOptional) {
        unreadable.set(label, { path: label, message: unreadableMessage });
      }

      continue;
    }

    reached.set(file, [...(reached.get(file) ?? []), label]);

    const text = texts.get(file);

    if (codeFilePattern.test(basename(file))) {
      continue;
    }

    if (text === undefined) {
      missing.add(file);
      continue;
    }

    const result = parsed.get(file) ?? parseJSONCTree(text);

    parsed.set(file, result);

    if (result.isValid) {
      pending.push(...collectExtendsPaths(item.path, result.root));
    }
  }

  return { reached, parsed, unreadable: [...unreadable.values()], missing: [...missing] };
}

const codeConfigMessage =
  'chex reads only JSON configs, so write the config as a plain `.oxlintrc.json` file that HEAD holds';

function collectFileFindings(
  path: string,
  file: string,
  result: JSONCTreeResult | undefined,
  isToolsRepo: boolean,
): LintOverrideFinding[] {
  if (codeFilePattern.test(basename(file))) {
    return [{ path, message: codeConfigMessage }];
  }

  if (result === undefined) {
    return [];
  }

  return result.isValid
    ? collectLintOverrideFindings(path, result.root, isToolsRepo)
    : [{ path, message: unparseableMessage(result.reason) }];
}
