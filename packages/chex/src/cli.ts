#!/usr/bin/env bun
import { rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { readOptionalText } from '@zgeoff/std';
import { runCIOnlyCommand } from './ci-only/run-ci-only-check.ts';
import { runCIPlanCommand } from './ci-plan/write-check-plan.ts';
import { writeCIPlanJSON } from './ci-plan/write-ci-plan-json.ts';
import { makeCheckRunner } from './cli/make-check-runner.ts';
import { runChex } from './cli/run-chex.ts';
import { runCommitsCommand } from './commits/run-commits-check.ts';
import { runDependencyGatesCommand } from './dependency-gates/run-dependency-gates-check.ts';
import { runInit } from './init/run-init.ts';
import { runLintOverridesCommand } from './lint-overrides/run-lint-overrides-check.ts';
import { runLocalPathsCommand } from './local-paths/run-local-paths-check.ts';
import { runNameLeaksCommand } from './name-leaks/run-name-leaks-check.ts';
import { writeTextFile } from './output/write-text-file.ts';
import { runPrBodyCheck } from './pr-body/run-pr-body-check.ts';
import { makePrDeps } from './pr/make-pr-deps.ts';
import { runPrCommand } from './pr/run-pr-command.ts';
import { runShellScriptsCommand } from './shell-scripts/run-shell-scripts-check.ts';
import { runTestLayoutCommand } from './test-layout/run-test-layout-check.ts';
import { runTestTimeoutsCommand } from './test-timeouts/run-test-timeouts-check.ts';
import { runTypecheckCommand } from './typecheck/run-typecheck-check.ts';
import { runUncommittedCommand } from './uncommitted/run-uncommitted-check.ts';
import { runWorkflowsCommand } from './workflows/run-workflows-check.ts';

process.exitCode = await runChex(process.argv.slice(2), {
  runCheck: makeCheckRunner({
    docsFolder: join(import.meta.dir, 'docs'),
    runScript: (argv) => Bun.spawn([...argv], { stdio: ['inherit', 'inherit', 'inherit'] }).exited,
    repoChecks: {
      commits: runCommitsCommand,
      'local-paths': runLocalPathsCommand,
      'test-timeouts': runTestTimeoutsCommand,
      'lint-overrides': runLintOverridesCommand,
      'test-layout': runTestLayoutCommand,
      'name-leaks': runNameLeaksCommand,
      'shell-scripts': runShellScriptsCommand,
      workflows: runWorkflowsCommand,
      'dependency-gates': runDependencyGatesCommand,
      uncommitted: runUncommittedCommand,
      typecheck: runTypecheckCommand,
      'pr-body': runPrBodyCheck,
    },
  }),
  runInit: () =>
    runInit({
      repoRoot: process.cwd(),
      readText: readOptionalText,
      writeText: writeTextFile,
      renameFile: (from, to) => rename(from, to),
      removeFile: (path) => rm(path, { force: true }),
      writeOutput: (text) => {
        process.stdout.write(text);
      },
      writeError: (text) => {
        process.stderr.write(text);
      },
    }),
  runPr: (args) => runPrCommand(args, makePrDeps({ cwd: process.cwd(), env: process.env })),
  runCIPlan: runCIPlanCommand,
  runCIOnly: runCIOnlyCommand,
  runCIPlanJSON: () =>
    writeCIPlanJSON({
      cwd: process.cwd(),
      readText: readOptionalText,
      writeOutput: (text) => {
        process.stdout.write(text);
      },
    }),
  writeOutput: (text) => {
    process.stdout.write(text);
  },
  writeError: (text) => {
    process.stderr.write(text);
  },
});
