const runAllNames = new Set([
  'bun.lock',
  'package-lock.json',
  'Cargo.lock',
  'Cargo.toml',
  'go.mod',
  'go.sum',
  'flake.lock',
  '.bun-version',
  '.nvmrc',
  '.tool-versions',
  'rust-toolchain',
  'rust-toolchain.toml',
]);

// True for a file that sets what every test builds on, at any depth.
export function isLockfileOrToolchainFile(path: string): boolean {
  return runAllNames.has(path.slice(path.lastIndexOf('/') + 1));
}
