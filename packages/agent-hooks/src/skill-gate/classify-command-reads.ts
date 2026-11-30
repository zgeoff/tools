import path from 'node:path';

export interface ClassifiedReads {
  readonly skills: readonly string[];
  readonly readPaths: readonly string[];
}

export function classifyCommandReads(
  readFiles: readonly string[],
  skillReadDirs: readonly string[],
  references: readonly string[],
): ClassifiedReads {
  const skills = readFiles.flatMap((file) =>
    skillReadDirs.flatMap((root) => {
      const parts = path.relative(root, file).split(path.sep);
      const [name, fileName] = parts;

      return parts.length === 2 && name !== '..' && fileName === 'SKILL.md' && name !== undefined
        ? [name]
        : [];
    }),
  );

  const readPaths = readFiles.filter((file) =>
    references.some((reference) =>
      skillReadDirs.some((root) => path.resolve(root, reference) === file),
    ),
  );

  return { skills: [...new Set(skills)], readPaths: [...new Set(readPaths)] };
}
