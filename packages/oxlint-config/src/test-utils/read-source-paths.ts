import { stat } from 'node:fs/promises';
import { join, relative } from 'node:path';

const sourcePattern = '**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}';

// The files oxlint lints for a target: the file itself, or every source file under the folder.
export async function readSourcePaths(directory: string, target: string): Promise<string[]> {
  const path = join(directory, target);

  const info = await stat(path);

  if (!info.isDirectory()) {
    return [relative(directory, path)];
  }

  const names = await Array.fromAsync(new Bun.Glob(sourcePattern).scan({ cwd: path }));

  return names
    .filter((name) => !name.split('/').includes('node_modules'))
    .map((name) => relative(directory, join(path, name)))
    .toSorted();
}
