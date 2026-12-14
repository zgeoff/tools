import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setImmediate } from 'node:timers/promises';

const hashLength = 16;
const smallFileBytes = 64 * 1024;
const yieldIntervalMs = 2;

// A hash of the template's name and of the relative path and content of each file that the globs
// match under root. The hash stays the same while those stay the same.
export async function readInputsHash(
  name: string,
  root: string,
  inputs: readonly string[],
): Promise<string> {
  const paths = new Set<string>();

  for (const pattern of inputs) {
    for await (const path of new Bun.Glob(pattern).scan({
      cwd: root,
      onlyFiles: true,
      dot: true,
    })) {
      paths.add(path);
    }
  }

  const hash = createHash('sha256').update(`${name}\0`);

  // Dispatching each small read to the worker pool dominates a tree of source files.
  // The template lock's refresh timer still needs a turn during a long scan.
  let yieldAt = performance.now() + yieldIntervalMs;

  for (const path of [...paths].toSorted()) {
    const file = join(root, path);
    const info = statSync(file);

    const content =
      info.isFile() && info.size <= smallFileBytes ? readFileSync(file) : await readFile(file);

    hash.update(`${path}\0${content.byteLength}\0`).update(content);

    if (performance.now() >= yieldAt) {
      await setImmediate();

      yieldAt = performance.now() + yieldIntervalMs;
    }
  }

  return hash.digest('hex').slice(0, hashLength);
}
