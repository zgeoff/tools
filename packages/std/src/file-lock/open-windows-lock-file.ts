import { FFIType, dlopen, ptr } from 'bun:ffi';
import { closeSync, openSync, writeFileSync } from 'node:fs';
import { resolve, toNamespacedPath } from 'node:path';
import type { LockFile } from './types.ts';

const genericReadWrite = 0xc0_00_00_00;

// Without the delete share, nobody can remove the file while a holder or a waiter has it open.
const shareReadWrite = 3;
const openExisting = 3;
const invalidHandle = -1n;

// Node and Bun have no lock binding for Windows, so the lock calls LockFileEx through Bun's FFI.
// The handle has no security attributes, so a process that the callback starts never inherits it.
export function openWindowsLockFile(lockPath: string): LockFile {
  // The record is written by path, so a callback that changes the working folder must not move it.
  const path = resolve(lockPath);

  // Creates a missing file, and fails with Node's own error for a path that can't be opened.
  closeSync(openSync(path, 'a'));

  const kernel = readKernel();
  const widePath = Buffer.from(`${toNamespacedPath(path)}\0`, 'utf16le');

  const handle = kernel.createFile(
    ptr(widePath),
    genericReadWrite,
    shareReadWrite,
    null,
    openExisting,
    0,
    null,
  );

  if (handle === invalidHandle) {
    throw new Error(`CreateFileW on ${path} failed with error ${String(kernel.readLastError())}`);
  }

  return {
    tryLock: () => tryLockHandle(kernel, handle, path),
    writeText: (text) => {
      writeFileSync(path, text);
    },
    close: () => {
      kernel.closeHandle(handle);
    },
  };
}

type Kernel = ReturnType<typeof loadKernel>;

const kernelCache: { kernel: Kernel | null } = { kernel: null };

function readKernel(): Kernel {
  kernelCache.kernel ??= loadKernel();

  return kernelCache.kernel;
}

function loadKernel() {
  const library = dlopen('kernel32.dll', {
    CreateFileW: {
      args: [
        FFIType.ptr,
        FFIType.u32,
        FFIType.u32,
        FFIType.ptr,
        FFIType.u32,
        FFIType.u32,
        FFIType.ptr,
      ],
      returns: FFIType.i64,
    },
    LockFileEx: {
      args: [FFIType.i64, FFIType.u32, FFIType.u32, FFIType.u32, FFIType.u32, FFIType.ptr],
      returns: FFIType.i32,
    },
    CloseHandle: { args: [FFIType.i64], returns: FFIType.i32 },
    GetLastError: { args: [], returns: FFIType.u32 },
  });

  return {
    createFile: library.symbols.CreateFileW,
    lockFile: library.symbols.LockFileEx,
    closeHandle: library.symbols.CloseHandle,
    readLastError: library.symbols.GetLastError,
  };
}

const failImmediately = 1;
const exclusiveLock = 2;
const lockViolation = 33;

function tryLockHandle(kernel: Kernel, handle: bigint, path: string): boolean {
  const range = buildLockRange();

  if (kernel.lockFile(handle, failImmediately | exclusiveLock, 0, 1, 0, ptr(range)) !== 0) {
    return true;
  }

  const code = kernel.readLastError();

  if (code === lockViolation) {
    return false;
  }

  throw new Error(`LockFileEx on ${path} failed with error ${String(code)}`);
}

const overlappedBytes = 32;
const offsetHighAt = 20;
const farOffsetHigh = 0x7f_ff_ff_ff;

// The OVERLAPPED struct that names the first locked byte. A Windows lock also refuses reads and
// writes of the bytes it covers, so it covers one byte far past the end of the owner's record.
function buildLockRange(): Uint8Array {
  const range = new Uint8Array(overlappedBytes);

  new DataView(range.buffer).setUint32(offsetHighAt, farOffsetHigh, true);

  return range;
}
