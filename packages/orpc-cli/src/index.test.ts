import { expect, test } from 'bun:test';
import { join } from 'node:path';

test('it loads the oRPC contract package, and no server package of oRPC or MCP', async () => {
  const build = await Bun.build({
    entrypoints: [join(import.meta.dir, 'index.ts')],
    target: 'bun',
    metafile: true,
  });

  const packages = Object.keys(build.metafile?.inputs ?? {}).flatMap(
    (path) => /.*node_modules\/(?<name>@[^\/]+\/[^\/]+)/v.exec(path)?.groups?.['name'] ?? [],
  );

  expect(packages).toContain('@orpc/contract');

  expect(packages).not.toIncludeAnyMembers([
    '@orpc/mcp',
    '@orpc/server',
    '@modelcontextprotocol/server',
  ]);
});
