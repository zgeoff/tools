import type { Pointer } from 'bun:ffi';
import { FFIType, dlopen, read } from 'bun:ffi';
import { closeSync, ftruncateSync, openSync, writeSync } from 'node:fs';
import type { LockFile } from './types.ts';

const lockExclusive = 2;
const lockNonBlocking = 4;

export function openFlockFile(path: string): LockFile {
  const descriptor = openSync(path, 'a');

  return {
    tryLock: () => {
      const libc = readLibc();

      if (libc.flock(descriptor, lockExclusive | lockNonBlocking) === 0) {
        return true;
      }

      const errno = libc.readErrno();

      if (errno === libc.wouldBlock) {
        return false;
      }

      throw new Error(`flock on ${path} failed with errno ${String(errno)}`);
    },
    writeText: (text) => {
      ftruncateSync(descriptor, 0);

      if (text !== '') {
        writeSync(descriptor, text);
      }
    },
    close: () => {
      closeSync(descriptor);
    },
  };
}

interface Libc {
  readonly flock: (descriptor: number, operation: number) => number;
  readonly readErrno: () => number;
  readonly wouldBlock: number;
}

const libcCache: { libc: Libc | null } = { libc: null };

// Node and Bun have no flock binding, so the lock calls libc's flock through Bun's FFI.
function readLibc(): Libc {
  libcCache.libc ??= loadLibc();

  return libcCache.libc;
}

function loadLibc(): Libc {
  if (process.platform === 'darwin') {
    const library = dlopen('libc.dylib', {
      flock: { args: [FFIType.i32, FFIType.i32], returns: FFIType.i32 },
      __error: { args: [], returns: FFIType.ptr },
    });

    return {
      flock: library.symbols.flock,

      // oxlint-disable-next-line no-underscore-dangle -- libc's own symbol name
      readErrno: () => readPointedInt(library.symbols.__error()),
      wouldBlock: 35,
    };
  }

  const symbols = {
    flock: { args: [FFIType.i32, FFIType.i32], returns: FFIType.i32 },
    __errno_location: { args: [], returns: FFIType.ptr },
  } as const;

  // A glibc host can also carry musl's loader, so the libc that loads decides, not the files.
  const library = openLinuxLibc(symbols);

  return {
    flock: library.symbols.flock,

    // oxlint-disable-next-line no-underscore-dangle -- libc's own symbol name
    readErrno: () => readPointedInt(library.symbols.__errno_location()),
    wouldBlock: 11,
  };
}

function readPointedInt(pointer: Pointer | bigint | null): number {
  if (typeof pointer !== 'number') {
    throw new TypeError('libc returned no errno location');
  }

  return read.i32(pointer, 0);
}

const muslArchitectures: Partial<Record<NodeJS.Architecture, string>> = {
  arm64: 'aarch64',
  x64: 'x86_64',
};

function openLinuxLibc<Symbols extends Parameters<typeof dlopen>[1]>(symbols: Symbols) {
  try {
    return dlopen('libc.so.6', symbols);
  } catch (error) {
    const muslArchitecture = muslArchitectures[process.arch];

    if (muslArchitecture === undefined) {
      throw error;
    }

    return dlopen(`libc.musl-${muslArchitecture}.so.1`, symbols);
  }
}
