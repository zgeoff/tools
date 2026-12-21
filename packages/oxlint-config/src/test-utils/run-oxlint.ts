import { join } from 'node:path';

export interface OxlintRun {
  exitCode: number;
  stdout: string;
}

const compileCacheDir = join(
  import.meta.dir,
  '..',
  '..',
  '..',
  '..',
  'node_modules',
  '.cache',
  'oxlint-config-node-compile-cache',
);

export async function runOxlint(args: readonly string[], cwd: string): Promise<OxlintRun> {
  const oxlintBin = join(import.meta.dir, '..', '..', '..', '..', 'node_modules', '.bin', 'oxlint');

  // oxlint lints on a thread per core, so a test run with a worker per core would start a thread
  // per core per worker and starve the other tests; one thread changes no result.

  // oxlint picks its format from the environment, such as GitHub's in Actions, so pin the one that
  // the tests read.
  const formatArgs = args.some((arg) => arg.startsWith('--format') || arg === '-f')
    ? []
    : ['--format=agent'];

  const subprocess = Bun.spawn([oxlintBin, '--threads=1', ...formatArgs, ...args], {
    cwd,

    // Node compiles oxlint's 1 MB of JS and the plugin's modules again in every run; its compile
    // cache cut a run with the plugin from 134 ms to 113 ms, and these tests start one per case.
    env: { ...process.env, NODE_COMPILE_CACHE: compileCacheDir },
    stdout: 'pipe',
    stderr: 'pipe',
  });

  const [exitCode, stdout] = await Promise.all([
    subprocess.exited,
    new Response(subprocess.stdout).text(),
  ]);

  return { exitCode, stdout };
}
