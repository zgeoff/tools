import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { runCheckedCommand } from '../../ci/run-checked-command.ts';
import { collectHistoricalTargets } from './collect-historical-targets.ts';
import type { BlobReader } from './make-blob-reader.ts';
import { resolveTargetPath } from './resolve-target-path.ts';
import type { ToolsCheckout } from './tools-checkout.ts';
import type { TreeFiles } from './types.ts';

export interface RetiredRemovalRequest {
  // The tree after the entries of the run landed on it.
  readonly files: TreeFiles;
  readonly links: ReadonlyMap<string, string>;
  readonly blobs: BlobReader;

  // Every target of the current manifest. The cleanup never removes one, so the run reads none of
  // their blobs.
  readonly currentTargets: readonly string[];

  // The names of the entries the run took, the repo's skip list, and the targets it copied.
  readonly taken: readonly string[];
  readonly skip: readonly string[];
  readonly copied: readonly string[];
}

// Runs the retired-file cleanup on a scratch folder that holds only the files of the repo it can
// remove, so no repo is checked out. Returns the path of each file it removed, as the manifests
// named it.
export async function readRetiredRemovals(
  checkout: ToolsCheckout,
  request: Readonly<RetiredRemovalRequest>,
): Promise<string[]> {
  const log = await runCheckedCommand(
    checkout.runCommand,
    ['git', 'log', '-p', '-U0', '--format=', '--no-color', '--', 'sync/manifest.json'],
    { cwd: checkout.cwd, env: checkout.env },
  );

  const current = new Set(
    request.currentTargets.map((target) => resolveTargetPath(target, request.links)),
  );

  const candidates = collectHistoricalTargets(log.stdout).flatMap((target) => {
    const path = resolveTargetPath(target, request.links);
    const file = current.has(path) ? undefined : request.files.get(path);

    return file === undefined || file.mode === '120000' ? [] : [{ target, file }];
  });

  if (candidates.length === 0) {
    return [];
  }

  const folder = await mkdtemp(join(tmpdir(), 'central-sync-retired-'));

  try {
    for (const [path, text] of request.links) {
      await mkdir(dirname(join(folder, path)), { recursive: true });
      await symlink(text, join(folder, path));
    }

    for (const candidate of candidates) {
      const path = join(folder, resolveTargetPath(candidate.target, request.links));

      const content = await request.blobs.readBytes(candidate.file.sha);

      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, content);
    }

    const result = await runCheckedCommand(
      checkout.runCommand,
      [
        'bash',
        join(checkout.cwd, 'scripts/src/remove-retired-sync-files.sh'),
        checkout.cwd,
        request.taken.map((name) => `${name},`).join(''),
        request.skip.join(','),
        request.copied.join('\n'),
        checkout.skillsCwd ?? '',
      ],
      { cwd: folder, env: checkout.env },
    );

    return result.stdout.split('\n').filter((path) => path !== '');
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
