import path from 'node:path';
import type { ReadFileContent, ToolGate } from './types.ts';

export async function readAvailableReferences(
  readContent: ReadFileContent,
  skillsDirs: readonly string[],
  tools: readonly ToolGate[],
): Promise<readonly string[]> {
  const references = [...new Set(tools.flatMap((gate) => gate.references))];

  const found = await Promise.all(
    references.map((reference) => probeReference(readContent, skillsDirs, reference)),
  );

  return references.filter((_, index) => found[index] === true);
}

async function probeReference(
  readContent: ReadFileContent,
  skillsDirs: readonly string[],
  reference: string,
): Promise<boolean> {
  const contents = await Promise.all(
    skillsDirs.map((skillsDir) => readContent(path.join(skillsDir, reference))),
  );

  return contents.some((content) => content !== null);
}
