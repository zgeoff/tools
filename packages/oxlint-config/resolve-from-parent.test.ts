import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import resolveFromParent from './resolve-from-parent.js';

test("it resolves a package from the parent's node_modules with Node's import conditions", async () => {
  const root = await mkdtemp(join(tmpdir(), readRunFolderPrefix('resolve-from-parent-test-')));

  onTestFinished(() => rm(root, { recursive: true, force: true }));

  const packageDir = join(root, 'node_modules', 'kiln-glaze');

  await mkdir(packageDir, { recursive: true });

  await writeFile(
    join(packageDir, 'package.json'),
    JSON.stringify({
      name: 'kiln-glaze',
      type: 'module',
      exports: { '.': { bun: './bun.js', require: './cjs.js', default: './esm.js' } },
    }),
  );

  await writeFile(join(packageDir, 'esm.js'), 'export {};\n');

  const resolverURL = pathToFileURL(join(import.meta.dir, 'resolve-from-parent.js')).href;
  const parentURL = pathToFileURL(join(root, 'package.json')).href;

  // oxlint loads the plugin under Node, so Node runs the resolver
  const subprocess = Bun.spawn(
    [
      'node',
      '--input-type=module',
      '-e',
      `import resolveFromParent from ${JSON.stringify(resolverURL)};
process.stdout.write(resolveFromParent('kiln-glaze', ${JSON.stringify(parentURL)}));`,
    ],
    { stdout: 'pipe', stderr: 'pipe' },
  );

  const [exitCode, stdout, stderr] = await Promise.all([
    subprocess.exited,
    new Response(subprocess.stdout).text(),
    new Response(subprocess.stderr).text(),
  ]);

  expect({ exitCode, stdout, stderr }).toStrictEqual({
    exitCode: 0,
    stdout: join(packageDir, 'esm.js'),
    stderr: '',
  });
});

test("it resolves a package from the parent's node_modules with Bun's conditions under Bun", async () => {
  const root = await mkdtemp(join(tmpdir(), readRunFolderPrefix('resolve-from-parent-test-')));

  onTestFinished(() => rm(root, { recursive: true, force: true }));

  const packageDir = join(root, 'node_modules', 'kiln-glaze');

  await mkdir(packageDir, { recursive: true });

  await writeFile(
    join(packageDir, 'package.json'),
    JSON.stringify({
      name: 'kiln-glaze',
      type: 'module',
      exports: { '.': { bun: './bun.js', require: './cjs.js', default: './esm.js' } },
    }),
  );

  await writeFile(join(packageDir, 'bun.js'), 'export {};\n');

  const resolved = resolveFromParent('kiln-glaze', pathToFileURL(join(root, 'package.json')).href);

  expect(resolved).toBe(join(packageDir, 'bun.js'));
});
