import { expect, onTestFinished, test } from 'bun:test';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { createFakeNpmRegistry } from '../test-utils/create-fake-npm-registry.ts';

async function setupTest() {
  const directory = await mkdtemp(
    join(import.meta.dir, readRunFolderPrefix('.test-run-audit-fix-')),
  );

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const registry = createFakeNpmRegistry();
  const server = Bun.serve({ port: 0, fetch: registry.fetch });

  onTestFinished(() => server.stop(true));

  const bin = join(directory, 'bin');
  const repo = join(directory, 'repo');

  await mkdir(bin);
  await mkdir(repo);
  await writeFile(join(repo, 'package.json'), '{"scripts":{"audit":"bun audit"}}\n');

  // A stand-in for bun on the PATH, which answers each call by its arguments.
  const writeBun = async (script: string) => {
    await writeFile(join(bin, 'bun'), `#!/bin/sh\ncase "$*" in\n${script}\n  *) exit 0 ;;\nesac\n`);
    await chmod(join(bin, 'bun'), 0o755);
  };

  const scriptPath = fileURLToPath(new URL('run-audit-fix.ts', import.meta.url));

  const runCLI = async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        scriptPath,
        '--title-file',
        join(directory, 'title.txt'),
        '--body-file',
        join(directory, 'body.md'),
        '--review-file',
        join(directory, 'review.txt'),
      ],
      {
        cwd: repo,
        env: {
          ...process.env,
          PATH: `${bin}:${process.env['PATH'] ?? ''}`,
          NPM_CONFIG_REGISTRY: server.url.href,
        },
        stdout: 'pipe',
        stderr: 'pipe',
      },
    );

    const [stderr, exitCode] = await Promise.all([new Response(child.stderr).text(), child.exited]);

    return { exitCode, stderr };
  };

  return { directory, repo, registry, writeBun, runCLI };
}

test('it prints its usage when a file argument is missing', () => {
  const scriptPath = fileURLToPath(new URL('run-audit-fix.ts', import.meta.url));
  const result = Bun.spawnSync(['bun', scriptPath, '--title-file', 'title.txt']);

  expect(result.exitCode).toBe(1);

  expect(result.stderr.toString()).toContain(
    'usage: run-audit-fix.ts --title-file <path> --body-file <path> --review-file <path> [--pending-ignores <path>] [--expiry-days <1-90>]',
  );
});

test("it dates a young fix's exclude by the gate bunfig.toml sets and lists it in the body", async () => {
  const ctx = await setupTest();

  await writeFile(join(ctx.repo, 'bunfig.toml'), '[install]\nminimumReleaseAge = 1209600\n');

  ctx.registry.seed('foo', {
    time: { '1.0.0': '2026-01-01T10:00:00.000Z', '2.0.0': '2026-12-28T10:00:00.000Z' },
  });

  await ctx.writeBun(
    `  "audit --json") echo '{}' ;;\n  "audit fix --json --ignore-scripts") echo '{"fixes":[{"name":"foo","from":"1.0.0","to":"2.0.0","newerThanMinimumReleaseAge":true}],"blocked":[],"unfixable":[]}' ;;`,
  );

  const run = await ctx.runCLI();
  const bunfig = await readFile(join(ctx.repo, 'bunfig.toml'), 'utf8');
  const body = await readFile(join(ctx.directory, 'body.md'), 'utf8');

  expect({ exitCode: run.exitCode, bunfig, body }).toMatchObject({
    exitCode: 0,
    bunfig:
      '[install]\nminimumReleaseAge = 1209600\n\n# foo 2.0.0 (published 2026-12-28, patches ) ages past the gate ~2027-01-12 — remove then (audit-fix)\nminimumReleaseAgeExcludes = ["foo"]\n',
    body: expect.stringContaining(
      '- `foo` 2.0.0, published 2026-12-28; remove the exclude on or after 2027-01-12',
    ),
  });
});

test("it fails with bun's exit code and stderr when the first audit fails", async () => {
  const ctx = await setupTest();

  await ctx.writeBun(`  "audit --json") echo 'error: audit service unavailable' >&2; exit 2 ;;`);

  const run = await ctx.runCLI();

  expect(run).toMatchObject({
    exitCode: 1,
    stderr: expect.stringContaining(
      "bun audit --json exited 2 and printed no JSON.\nbun's stderr:\nerror: audit service unavailable\n",
    ),
  });
});
