// A lock file this process has open. The kernel drops its lock when the process ends.
export interface LockFile {
  // Takes the lock when nobody holds it, and reports whether it did.
  readonly tryLock: () => boolean;

  // Replaces the file's text. Call it only with the lock held.
  readonly writeText: (text: string) => void;

  // Lets go of the lock.
  readonly close: () => void;
}
