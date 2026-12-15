import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, normalize } from 'node:path';
import { setImmediate } from 'node:timers/promises';

const hashLength = 16;
const smallFileBytes = 64 * 1024;
const yieldIntervalMs = 2;

// Hash the template's name and the relative paths and contents left after exclusions.
export async function readInputsHash(
  name: string,
  root: string,
  inputs: readonly string[],
  exclude: readonly string[] = [],
): Promise<string> {
  const paths = new Set<string>();

  const exclusions = exclude.map((pattern) => {
    const relative = normalize(pattern);

    // A negated glob can drop every input and leave the template permanently stale.
    if (relative.startsWith('!')) {
      throw new TypeError(`a template cannot use a negated exclusion: ${pattern}`);
    }

    return new Bun.Glob(relative);
  });

  for (const pattern of inputs) {
    for await (const path of new Bun.Glob(pattern).scan({
      cwd: root,
      onlyFiles: true,
      dot: true,
    })) {
      if (exclusions.length > 0) {
        // Bun keeps ./ and ../ segments from the input glob. Normalize only for
        // matching so existing template keys still hash the original paths.
        const relative = normalize(path);

        if (exclusions.some((glob) => glob.match(relative))) {
          continue;
        }
      }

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
