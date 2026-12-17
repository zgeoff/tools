import { dirname, join } from 'node:path';
import { isRecord } from '@zgeoff/std';

// Whether the nearest installed @zgeoff/chex, looking in the folder and each folder above it, has
// the `./pr` export. False when none is installed or its package.json cannot be read.
export async function probeChexPr(folder: string): Promise<boolean> {
  const manifest = join(folder, 'node_modules/@zgeoff/chex/package.json');

  const isInstalled = await Bun.file(manifest).exists();

  if (isInstalled) {
    return readHasPrExport(manifest);
  }

  const parent = dirname(folder);

  return parent === folder ? false : probeChexPr(parent);
}

async function readHasPrExport(manifest: string): Promise<boolean> {
  try {
    const content: unknown = await Bun.file(manifest).json();

    return isRecord(content) && isRecord(content['exports']) && './pr' in content['exports'];
  } catch {
    return false;
  }
}
