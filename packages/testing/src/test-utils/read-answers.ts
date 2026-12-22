export type Answer = readonly [status: number, body: string];

// Gets each path under the base. The base is written as <api> in each body, so the answers of two
// bases compare.
export function readAnswers(base: string, paths: readonly string[]): Promise<Answer[]> {
  return Promise.all(
    paths.map(async (path) => {
      const response = await fetch(`${base}${path}`);
      const text = await response.text();

      return [response.status, text.replaceAll(base, '<api>')] as const;
    }),
  );
}
