import path from 'node:path';
import type { ToolGate } from './types.ts';

export type ProbeFile = (filePath: string) => Promise<boolean>;

// Maps each reference to the path a session reads it at: the first skills folder that holds it,
// relative to the project when the folder is inside it.
export async function readAvailableReferences(
  probeFile: ProbeFile,
  projectDir: string,
  skillsDirs: readonly string[],
  tools: readonly ToolGate[],
): Promise<ReadonlyMap<string, string>> {
  const references = [...new Set(tools.flatMap((gate) => gate.references))];

  const found = await Promise.all(
    references.map(async (reference) => {
      const located = await readReferencePath(probeFile, skillsDirs, reference);

      return located === null ? [] : [[reference, toShownPath(projectDir, located)] as const];
    }),
  );

  return new Map(found.flat());
}

async function readReferencePath(
  probeFile: ProbeFile,
  skillsDirs: readonly string[],
  reference: string,
): Promise<string | null> {
  for (const skillsDir of skillsDirs) {
    const candidate = path.join(skillsDir, reference);

    const exists = await probeFile(candidate);

    if (exists) {
      return candidate;
    }
  }

  return null;
}

function toShownPath(projectDir: string, filePath: string): string {
  const relative = path.relative(projectDir, filePath);

  return relative.startsWith('..') || path.isAbsolute(relative) ? filePath : relative;
}
