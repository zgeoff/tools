import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { isRecord } from '../guards/is-record.ts';
import { openFlockFile } from './open-flock-file.ts';
import { openWindowsLockFile } from './open-windows-lock-file.ts';
import type { LockFile } from './types.ts';

export interface FileLockOwner {
  readonly pid: number;
  readonly host: string;

  // Tells apart two holders that had the same pid, since the kernel reuses a pid.
  readonly token: string;

  readonly acquiredAt: string;
}

export type FileLockResult<Value> =
  | { readonly kind: 'ran'; readonly value: Value }
  | { readonly kind: 'busy'; readonly holder: FileLockOwner | null };

export interface FileLockOptions {
  // How long to wait for another holder to let go before the result is busy. 0 tries once.
  readonly waitMs?: number;
}

// The kernel drops the lock when its holder's file closes, a crash included, so a dead holder's lock
// needs no takeover. The file stays, since a waiter that opened it before a removal would lock the
// removed file while a new caller locks its replacement.
export async function withFileLock<Value>(
  path: string,
  fn: () => Promise<Value>,
  options: FileLockOptions = {},
): Promise<FileLockResult<Value>> {
  const file = openLockFile(path);

  try {
    const isLocked = await waitForLock(file, options.waitMs ?? 0);

    if (!isLocked) {
      return { kind: 'busy', holder: readFileLockOwner(path) };
    }

    writeOwner(file);

    try {
      return { kind: 'ran', value: await fn() };
    } finally {
      file.writeText('');
    }
  } finally {
    file.close();
  }
}

function openLockFile(path: string): LockFile {
  return process.platform === 'win32' ? openWindowsLockFile(path) : openFlockFile(path);
}

const retryMs = 25;

async function waitForLock(file: LockFile, waitMs: number): Promise<boolean> {
  const deadlineMs = Date.now() + waitMs;

  for (;;) {
    if (file.tryLock()) {
      return true;
    }

    if (Date.now() >= deadlineMs) {
      return false;
    }

    const remainingMs = Math.max(deadlineMs - Date.now(), 0);

    await Bun.sleep(Math.min(retryMs, remainingMs));
  }
}

// A holder can be between taking the lock and writing its record, so an empty or partial record
// reads as null.
function readFileLockOwner(path: string): FileLockOwner | null {
  try {
    return parseFileLockOwner(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

function parseFileLockOwner(text: string): FileLockOwner | null {
  const value: unknown = JSON.parse(text);

  if (
    isRecord(value) &&
    typeof value['pid'] === 'number' &&
    typeof value['host'] === 'string' &&
    typeof value['token'] === 'string' &&
    typeof value['acquiredAt'] === 'string'
  ) {
    return {
      pid: value['pid'],
      host: value['host'],
      token: value['token'],
      acquiredAt: value['acquiredAt'],
    };
  }

  return null;
}

// The record goes in only after the lock is held, so a caller that finds the lock busy never
// truncates the holder's record.
function writeOwner(file: LockFile): void {
  const owner: FileLockOwner = {
    pid: process.pid,
    host: hostname(),
    token: randomUUID(),
    acquiredAt: new Date().toISOString(),
  };

  file.writeText(JSON.stringify(owner));
}
