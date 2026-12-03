import { buildCopyPlan } from '../build-copy-plan.ts';
import type { ExistingWorkflow } from '../build-copy-plan.ts';
import { buildSyncRowSplit } from '../build-sync-row-split.ts';
import { buildToolsPin } from '../build-tools-pin.ts';
import { isWorkflowPath } from '../is-workflow-path.ts';
import type { SyncEntry } from '../parse-sync-entries.ts';
import { renderSyncCommitSubject } from '../render-sync-commit-subject.ts';
import { selectSyncFiles } from '../select-sync-files.ts';
import { buildGitMode } from './build-git-mode.ts';
import { hashGitBlob } from './hash-git-blob.ts';
import type { BlobReader } from './make-blob-reader.ts';
import { readStrippedMarkdown } from './read-stripped-markdown.ts';
import { resolveTargetPath } from './resolve-target-path.ts';
import type { ToolsCheckout } from './tools-checkout.ts';
import type { EntryChange, FileChange, TreeFile } from './types.ts';

export interface EntryChangesDependencies {
  readonly checkout: ToolsCheckout;
  readonly blobs: BlobReader;

  // Reads a file of the checkout of zgeoff/tools.
  readonly readSource: (path: string) => Promise<Uint8Array>;
}

export interface EntryChangesRequest {
  readonly repo: string;
  readonly entries: readonly SyncEntry[];

  // The tree of main. The run changes a copy of it entry by entry, so each entry sees what the
  // earlier ones wrote.
  readonly files: Map<string, TreeFile>;
  readonly links: ReadonlyMap<string, string>;

  // The commit of zgeoff/tools the run syncs, which the copied workflows pin.
  readonly syncSha: string;

  // The line that marks a workflow file repo-sync wrote.
  readonly marker: string;
}

export interface EntryChanges {
  readonly changes: readonly EntryChange[];

  // The names of the entries the run took, and the targets it copied.
  readonly taken: readonly string[];
  readonly copied: readonly string[];
}

// Computes one commit per entry whose files differ from the repo's, and changes the request's file
// map to the state after them. An entry that fails fails the repo, and nothing is written.
export async function readEntryChanges(
  dependencies: EntryChangesDependencies,
  request: Readonly<EntryChangesRequest>,
): Promise<EntryChanges> {
  const changes: EntryChange[] = [];
  const copied: string[] = [];

  for (const entry of request.entries) {
    if (entry.files.some((file) => file.repo === 'zgeoff/skills')) {
      throw new Error(
        `${entry.name} takes its sources from zgeoff/skills, which repo-sync no longer copies from`,
      );
    }

    const files = await readEntryFileChanges(dependencies, request, entry);

    copied.push(...files.copied);

    if (files.changes.length > 0) {
      changes.push({
        name: entry.name,
        description: entry.description,
        subject: renderSyncCommitSubject(entry),
        files: files.changes,
      });
    }
  }

  return { changes, taken: request.entries.map((entry) => entry.name), copied };
}

const sourcePrefix = '.repo-sync/';

async function readEntryFileChanges(
  dependencies: EntryChangesDependencies,
  request: Readonly<EntryChangesRequest>,
  entry: SyncEntry,
): Promise<{ changes: FileChange[]; copied: string[] }> {
  const rows = selectSyncFiles(entry.files, request.repo);

  const existingWorkflows = new Map<string, ExistingWorkflow>();

  for (const row of buildSyncRowSplit(rows).taken.filter((candidate) =>
    isWorkflowPath(candidate.target),
  )) {
    const current = request.files.get(resolveTargetPath(row.target, request.links));

    if (current !== undefined && current.mode !== '120000') {
      const targetText = await dependencies.blobs.readText(current.sha);
      const sourceBytes = await dependencies.readSource(row.source.slice(sourcePrefix.length));

      const sourceText = new TextDecoder().decode(sourceBytes);

      existingWorkflows.set(row.target, { targetText, sourceText });
    }
  }

  const plan = buildCopyPlan({ rows, existingWorkflows, marker: request.marker });

  if (plan.conflicts.length > 0) {
    throw new Error(
      `${plan.conflicts.join(', ')} is the repo's own workflow, so ${entry.name} does not overwrite it; move its jobs to a file with another name, or add ${entry.name} to skip`,
    );
  }

  const changes: FileChange[] = [];

  for (const copy of plan.copies) {
    const sourceBytes = await dependencies.readSource(copy.source.slice(sourcePrefix.length));

    const path = resolveTargetPath(copy.target, request.links);
    const current = request.files.get(path);
    const mode = buildGitMode(copy.mode);

    const text = new TextDecoder().decode(sourceBytes);

    const content = await readCopyContent(dependencies, request, {
      isPinned: copy.isPinned,
      isStripped: plan.strippedTargets.includes(copy.target),
      target: copy.target,
      text,
      sourceBytes,
      excluded: plan.excluded,
    });

    const sha = hashGitBlob(content);

    if (current?.sha === sha && current.mode === mode) {
      continue;
    }

    // A copy that differs from the repo's only by its pin keeps the repo's text, so a commit that
    // changes no synced file opens no pull request; the pin moves with the next one that does.
    if (copy.isPinned && current !== undefined && current.mode === mode) {
      const currentText = await dependencies.blobs.readText(current.sha);

      const pinned = new TextDecoder().decode(content);

      if (buildToolsPin(currentText, request.syncSha) === pinned) {
        continue;
      }
    }

    request.files.set(path, { sha, mode });
    changes.push({ kind: 'write', path, mode, content });
  }

  return { changes, copied: plan.copies.map((copy) => copy.target) };
}

interface CopyContentRequest {
  readonly isPinned: boolean;
  readonly isStripped: boolean;
  readonly target: string;
  readonly text: string;
  readonly sourceBytes: Uint8Array;
  readonly excluded: readonly string[];
}

async function readCopyContent(
  dependencies: EntryChangesDependencies,
  request: Readonly<EntryChangesRequest>,
  copy: Readonly<CopyContentRequest>,
): Promise<Uint8Array> {
  if (copy.isPinned) {
    return new TextEncoder().encode(buildToolsPin(copy.text, request.syncSha));
  }

  if (copy.isStripped) {
    const stripped = await readStrippedMarkdown(dependencies.checkout, {
      target: copy.target,
      text: copy.text,
      excluded: copy.excluded,
    });

    return new TextEncoder().encode(stripped);
  }

  return copy.sourceBytes;
}
