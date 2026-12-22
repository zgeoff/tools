import { lstatSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { registerTestCleanup } from '../core/register-test-cleanup.ts';
import { signalGroup } from '../process/signal-group.ts';
import { toExitCode } from '../to-exit-code.ts';
import { createStubBin } from './create-stub-bin.ts';
import { linkCommands } from './link-commands.ts';

export interface BashScriptRun {
  readonly script: string;
  readonly args: readonly string[];

  // The test's own bin folder, which is the whole PATH.
  readonly stubDirectory: string;

  // The test's own temp folder. HOME and TMPDIR are its home and tmp folders.
  readonly tempDirectory: string;

  // The real commands to link into the stub folder. A stand-in of the same name stays, and a link
  // that an earlier call made goes.
  readonly commands: readonly string[];

  // The script's whole environment, besides PATH, HOME and TMPDIR, which this call sets.
  readonly env: Readonly<Record<string, string>>;

  // The script's working directory; unset: the temp folder.
  readonly cwd?: string;

  // What the script reads on stdin; unset: nothing.
  readonly stdin?: string;
}

export interface BashScriptResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

// Runs the script with bash and only the commands the test names, and never throws on a failed
// exit. A script still running when the test ends gets SIGKILL, with every process of its group.
export async function runBashScript(run: BashScriptRun): Promise<BashScriptResult> {
  const bash = Bun.which('bash');

  if (bash === null) {
    throw new Error('bash is not on PATH');
  }

  writeCommands(run.stubDirectory, run.commands);

  const home = join(run.tempDirectory, 'home');
  const temp = join(run.tempDirectory, 'tmp');

  mkdirSync(home, { recursive: true });
  mkdirSync(temp, { recursive: true });

  const child = Bun.spawn([bash, run.script, ...run.args], {
    cwd: run.cwd ?? run.tempDirectory,
    env: { ...run.env, PATH: run.stubDirectory, HOME: home, TMPDIR: temp },
    stdin: run.stdin === undefined ? 'ignore' : new TextEncoder().encode(run.stdin),
    stdout: 'pipe',
    stderr: 'pipe',
    detached: true,
  });

  registerTestCleanup(() => {
    signalGroup(child.pid, 'SIGKILL');
  });

  const [stdout, stderr] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);

  const exitCode = await child.exited;

  return {
    exitCode: toExitCode(exitCode, child.signalCode),
    stdout,
    stderr,
  };
}

// each reaches another host, and OpenSSH reads its config from the passwd home, whatever HOME holds
const remoteTools = ['ssh', 'scp', 'sftp', 'rsync', 'tailscale'];

function writeCommands(directory: string, commands: readonly string[]): void {
  const refused = commands.find((name) => remoteTools.includes(name) || name.includes('/'));

  if (refused !== undefined) {
    throw new Error(`runBashScript never links ${refused}: it takes a stand-in or a bare name`);
  }

  mkdirSync(directory, { recursive: true });

  for (const tool of remoteTools) {
    const entry = lstatSync(join(directory, tool), { throwIfNoEntry: false });

    if (entry === undefined) {
      // with answers given, every call that matches none is logged and exits 97
      createStubBin(directory, tool, { answers: [] });
    } else if (!entry.isFile()) {
      throw new Error(`${join(directory, tool)} is no stand-in, so it may reach a real host`);
    }
  }

  removeLinks(directory);

  linkCommands(
    directory,
    commands.filter(
      (name) => lstatSync(join(directory, name), { throwIfNoEntry: false })?.isFile() !== true,
    ),
  );
}

function removeLinks(directory: string): void {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) {
      rmSync(join(directory, entry.name));
    }
  }
}
