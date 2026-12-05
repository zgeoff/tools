import type { OxcParserModule } from '../test-layout/oxc-parser-module.ts';
import { collectNameHits } from './collect-name-hits.ts';
import type { NameLeak, WordLists } from './types.ts';

export interface SourceFile {
  // relative to the repo root
  readonly path: string;

  readonly text: string;
}

// Each name that a file holds. The parse of each file is dropped once its names are found, so the
// trees of a large repo never sit in memory together.
export function collectNameLeaks(
  parser: OxcParserModule,
  sources: readonly SourceFile[],
  names: readonly string[],
  lists: WordLists,
): NameLeak[] {
  return sources.flatMap((source) => {
    const parsed = parser.parseSync(source.path, source.text);
    const [error] = parsed.errors;

    if (error !== undefined) {
      throw new Error(`cannot parse ${source.path}: ${error.message}`);
    }

    return collectNameHits(parsed.program, names, lists).map((name) => ({
      file: source.path,
      name,
    }));
  });
}
