#!/usr/bin/env bun
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { availableParallelism, totalmem } from 'node:os';
import { join } from 'node:path';
import { readOptionalText } from '@zgeoff/std';
import { createBenchWorkFolder } from './bench/create-bench-work-folder.ts';
import { processRuntime } from './browser/process-runtime.ts';
import { removePath } from './browser/remove-path.ts';
import { wireBrowserLaneHooks } from './browser/wire-browser-lane-hooks.ts';
import { runCLI } from './cli/run-cli.ts';
import { readCommandOutput } from './command/read-command-output.ts';
import type { CommandOutput, ReadCommandOptions } from './command/read-command-output.ts';
import { runCommand } from './command/run-command.ts';
import { readRigConfig } from './config/read-rig-config.ts';
import { initFiles } from './init/init-files.ts';
import { readPeakResetWarning } from './test-memory/read-peak-reset-warning.ts';
import { readImportEdges } from './unit/read-import-edges.ts';
import { readWorkerCount } from './unit/read-worker-count.ts';
import { resolveDietScript } from './unit/resolve-diet-script.ts';
import { probeWorkspaceRepo } from './workspace/probe-workspace-repo.ts';
import { readBranchFiles } from './workspace/read-branch-files.ts';
import { readGitCommonDir } from './workspace/read-git-common-dir.ts';
import { readTrackedFiles } from './workspace/read-tracked-files.ts';

// A signal stops the run's processes through the abort, and the run waits for them to exit before
// it returns, so a lane's stop hook and folder cleanup still run.
const controller = new AbortController();

function handleSignal() {
  controller.abort();
}

process.on('SIGINT', handleSignal);
process.on('SIGTERM', handleSignal);
process.on('SIGHUP', handleSignal);

const output = {
  out: (text: string) => {
    process.stdout.write(text);
  },
  err: (text: string) => {
    process.stderr.write(text);
  },
};

// `bun run` starts a package script in the folder of the package that defines it.
const repoRoot = process.cwd();

function readOutput(
  command: readonly string[],
  options: ReadCommandOptions,
): Promise<CommandOutput> {
  return readCommandOutput(command, options, processRuntime);
}

try {
  process.exitCode = await runCLI(
    process.argv.slice(2),
    {
      repoRoot,
      environment: process.env,
      signal: controller.signal,
      runID: String(process.pid),
    },
    {
      dietScript: resolveDietScript(),
      benchScript: join(import.meta.dir, 'bench', 'run-bench-file.ts'),
      output,
      sources: { cwd: repoRoot, probeFile: existsSync },
      readConfig: (root) =>
        readRigConfig(root, { probeFile: existsSync, importModule: (path) => import(path) }),
      probeWorkspaceRepo,
      readTrackedFiles,
      readPeakResetWarning,
      readImportEdges,
      readBranchFiles: (folder, environment) =>
        readBranchFiles(folder, environment, { readCommandOutput: readOutput }),
      initFiles,
      readWorkerCount: () =>
        readWorkerCount({
          env: process.env,
          cores: availableParallelism(),
          totalMemory: totalmem(),
          procRoot: '/proc',
          cgroupRoot: '/sys/fs/cgroup',
          readText: readOptionalText,
        }),
      importModule: (path) => import(path),
      createWorkFolder: (root) =>
        createBenchWorkFolder(root, {
          readGitCommonDir: (gitRoot) =>
            readGitCommonDir(gitRoot, process.env, { readCommandOutput: readOutput }),
          createFolder: async (path) => {
            await mkdir(path, { recursive: true });
          },
          createTempFolder: (prefix) => mkdtemp(prefix),
        }),
      readText: async (path) => {
        const text = await readOptionalText(path);

        return text ?? null;
      },
      probeFolder: (path) => Promise.resolve(existsSync(path)),
      removeFolder: removePath,
      readCommandOutput: readOutput,
      runCommand,
      wireBrowserLaneHooks,
    },
  );
} catch (error) {
  console.error('rig:', error);

  process.exitCode = 1;
}

// A lane's start or stop hook can leave a live handle behind, such as an interval, which keeps the
// process open until an outer kill, so the process exits with the run's exit code once the run has
// returned.
process.exit();
