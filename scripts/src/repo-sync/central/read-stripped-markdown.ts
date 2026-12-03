import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nodeFileSystem } from '../../ci/node-file-system.ts';
import { runCheckedCommand } from '../../ci/run-checked-command.ts';
import type { ToolsCheckout } from './tools-checkout.ts';

export interface StrippedMarkdownRequest {
  // The path the file has in the repo, which the block paths are relative to.
  readonly target: string;
  readonly text: string;

  // The targets the repo does not receive.
  readonly excluded: readonly string[];
}

// Runs the block stripper on a copy of the file, so the repo needs no checkout.
export async function readStrippedMarkdown(
  checkout: ToolsCheckout,
  request: Readonly<StrippedMarkdownRequest>,
): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'central-sync-markdown-'));

  try {
    await nodeFileSystem.writeText(join(folder, request.target), request.text);

    await runCheckedCommand(
      checkout.runCommand,
      [
        'bash',
        join(checkout.cwd, 'scripts/src/remove-excluded-blocks.sh'),
        request.target,
        ...request.excluded,
      ],
      { cwd: folder, env: checkout.env },
    );

    return await readFile(join(folder, request.target), 'utf8');
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
