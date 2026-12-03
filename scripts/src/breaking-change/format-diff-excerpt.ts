// The diff cut to its first lines, with a count of the lines it leaves out.
export function formatDiffExcerpt(diff: string, lineCap: number): string {
  const lines = diff.replace(/\n$/u, '').split('\n');

  if (lines.length <= lineCap) {
    return diff;
  }

  return `${lines.slice(0, lineCap).join('\n')}\n... ${lines.length - lineCap} more lines\n`;
}
