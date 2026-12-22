import { statSync } from 'node:fs';
import { mkdir, readFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { GitError, simpleGit } from 'simple-git';
import type { SimpleGit } from 'simple-git';
import { match } from 'ts-pattern';
import type { HookResult, RepoContext } from '../types.ts';
import { bashSnapshotSchema } from './bash-snapshot-schema.ts';
import { buildBashChangeOutput } from './build-bash-change-output.ts';
import { buildBashCheckFailureOutput } from './build-bash-check-failure-output.ts';
import { buildBashSkillGateOutput } from './build-bash-skill-gate-output.ts';
import { buildEditOutput } from './build-edit-output.ts';
import { buildSkillReadDirs } from './build-skill-read-dirs.ts';
import { buildSkillsDirs } from './build-skills-dirs.ts';
import { buildToolGateOutput } from './build-tool-gate-output.ts';
import { collectBashCandidates } from './collect-bash-candidates.ts';
import { collectChangedPaths } from './collect-changed-paths.ts';
import { collectGateSkills } from './collect-gate-skills.ts';
import { collectWrittenPaths } from './collect-written-paths.ts';
import { formatUnreadableRulesDenial } from './format-unreadable-rules-denial.ts';
import { parseHookInput } from './parse-hook-input.ts';
import { parseSkillGateRules } from './parse-skill-gate-rules.ts';
import { pickCommitRange } from './pick-commit-range.ts';
import { pickComparisonStep } from './pick-comparison-step.ts';
import { pickRecordStep } from './pick-record-step.ts';
import { pickRulesRepair } from './pick-rules-repair.ts';
import { planBashSkillGate } from './plan-bash-skill-gate.ts';
import { planSkillGate } from './plan-skill-gate.ts';
import { planToolGate } from './plan-tool-gate.ts';
import { probeFile } from './probe-file.ts';
import { readAvailableReferences } from './read-available-references.ts';
import { readCommitHashes } from './read-commit-hashes.ts';
import { readCommittedPaths } from './read-committed-paths.ts';
import { readFileContent } from './read-file-content.ts';
import { readFileHashes } from './read-file-hashes.ts';
import { readRulesState } from './read-rules-state.ts';
import { readSessionAvailableSkills } from './read-session-available-skills.ts';
import { readSessionLoads } from './read-session-loads.ts';
import { readWorkTree } from './read-work-tree.ts';
import { recordCommandReads } from './record-command-reads.ts';
import { recordLifecycle } from './record-lifecycle.ts';
import { recordNewUnknowns } from './record-new-unknowns.ts';
import { resolveStateDir } from './resolve-state-dir.ts';
import { toHookResult } from './to-hook-result.ts';
import type {
  BashChangeHookOutput,
  BashComparison,
  BashResultStep,
  BashSnapshot,
  GateOutput,
  HookInput,
  PostToolEvent,
  RecordedSnapshot,
  RulesFileSystem,
  RulesState,
  SkillGateHookOutput,
  SkillGateRules,
  WrittenPath,
} from './types.ts';

const ALLOW: HookResult = { kind: 'allow' };
const RULES_PATH = '.claude/skill-gate.json';

const RULES_FILE_SYSTEM: RulesFileSystem = {
  stat,
  readText: (filePath) => readFile(filePath, 'utf8'),
};

export async function runSkillGate(payload: unknown, context: RepoContext): Promise<HookResult> {
  const parsedInput = parseHookInput(context.harness, payload);

  if (parsedInput === null) {
    return ALLOW;
  }

  // A plain git status refreshes the index under index.lock, which fails a git command that runs
  // beside the hook. simple-git refuses an env it is handed that holds GIT_EDITOR, so set it here.
  process.env['GIT_OPTIONAL_LOCKS'] = '0';

  const projectDir = context.projectDir;
  const skillsDirs = buildSkillsDirs(projectDir, context.homeDir, context.harness);
  const skillReadDirs = buildSkillReadDirs(projectDir, skillsDirs);

  const rulesState = await readRulesState(RULES_FILE_SYSTEM, path.join(projectDir, RULES_PATH));

  if (parsedInput.kind === 'lifecycle') {
    if (rulesState.kind !== 'missing') {
      await recordLifecycle(parsedInput, skillReadDirs);
    }

    return ALLOW;
  }

  return match(rulesState)
    .returnType<Promise<HookResult>>()
    .with({ kind: 'missing' }, () => Promise.resolve(ALLOW))
    .with({ kind: 'unreadable' }, (state) =>
      checkUnreadableRules(parsedInput, { projectDir, git: simpleGit(projectDir) }, state),
    )
    .with({ kind: 'readable' }, (state) =>
      checkRules(parsedInput, {
        projectDir,
        skillsDirs,
        skillReadDirs,
        homeDir: context.homeDir,
        rulesText: state.text,
      }),
    )
    .exhaustive();
}

interface UnreadableRulesProject {
  readonly projectDir: string;
  readonly git: SimpleGit;
}

async function checkUnreadableRules(
  input: HookInput,
  project: UnreadableRulesProject,
  state: Extract<RulesState, { kind: 'unreadable' }>,
): Promise<HookResult> {
  if (input.event !== 'PreToolUse') {
    return ALLOW;
  }

  const call = pickBlockedCall(input, project.projectDir);

  if (call === null) {
    return ALLOW;
  }

  const isTrackedFile = state.cause === 'folder' ? await probeTrackedRulesFile(project.git) : false;

  return {
    kind: 'block',
    message: formatUnreadableRulesDenial({
      reason: state.reason,
      call,
      repair: pickRulesRepair(state.cause, isTrackedFile),
    }),
  };
}

const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'apply_patch']);

function pickBlockedCall(input: HookInput, projectDir: string): string | null {
  if (input.toolName !== null && input.toolName !== 'Bash' && !EDIT_TOOLS.has(input.toolName)) {
    return `this call to ${input.toolName}`;
  }

  // The Bash parser misses writes such as `ext=ts; printf x > src/a.$ext`, and with no rules the
  // PostToolUse check has no snapshot to compare, so every command is denied.
  if (input.command !== null) {
    return 'this Bash command';
  }

  const [edit] = collectProjectEdits(input, projectDir);

  return edit === undefined ? null : `this edit to ${edit.filePath}`;
}

interface ProjectEdit {
  readonly filePath: string;
  readonly relativePath: string;
}

function collectProjectEdits(input: HookInput, projectDir: string): readonly ProjectEdit[] {
  return input.editPaths
    .map((editPath) => path.resolve(input.cwd, editPath))
    .map((filePath) => ({ filePath, relativePath: toProjectPath(projectDir, filePath) }))
    .filter((edit) => !isOutsideProject(edit.relativePath));
}

function toProjectPath(projectDir: string, absolute: string): string {
  return path.relative(projectDir, absolute).split(path.sep).join('/');
}

function isOutsideProject(fromProject: string): boolean {
  return fromProject === '..' || fromProject.startsWith('../') || path.isAbsolute(fromProject);
}

// A git checkout of a tracked symlink to a folder brings the same folder back.
async function probeTrackedRulesFile(git: SimpleGit): Promise<boolean> {
  try {
    const entries = await git.raw(['ls-files', '--stage', '--', RULES_PATH]);

    return entries
      .split('\n')
      .some((entry) => entry.startsWith('100') && entry.endsWith(`\t${RULES_PATH}`));
  } catch (error) {
    if (error instanceof GitError) {
      return false;
    }

    throw error;
  }
}

interface RulesProject {
  readonly projectDir: string;
  readonly skillsDirs: readonly string[];
  readonly skillReadDirs: readonly string[];
  readonly homeDir: string | null;
  readonly rulesText: string;
}

async function checkRules(input: HookInput, project: RulesProject): Promise<HookResult> {
  if (input.toolName !== null && input.event === 'PreToolUse') {
    const toolResult = await checkToolCall({
      ...project,
      hookInput: input,
      toolName: input.toolName,
    });

    if (toolResult !== null) {
      return toolResult;
    }
  }

  if (input.command !== null) {
    if (input.harness === 'codex' && input.event === 'PostToolUse') {
      await recordCommandReads(input, input.command, project);
    }

    return checkBash({ ...project, hookInput: input, command: input.command });
  }

  if (input.event !== 'PreToolUse') {
    return ALLOW;
  }

  const edits = collectProjectEdits(input, project.projectDir);

  if (edits.length === 0) {
    return ALLOW;
  }

  const parsed = parseSkillGateRules(project.rulesText);

  if (!parsed.ok) {
    const emptyPlan = { missing: [], unknown: [] };
    const unchecked = edits.map((edit) => ({ filePath: edit.filePath, plan: emptyPlan }));

    return toHookResult(buildEditOutput(input.harness, unchecked, { rulesError: parsed.error }));
  }

  const loaded = await readSessionLoads(input);
  const availableSkills = await readSessionAvailableSkills(project.skillsDirs, loaded);

  const entries = await Promise.all(
    edits.map(async (edit) => {
      const plan = planSkillGate({
        rules: parsed.rules,
        relativePath: edit.relativePath,
        loadedSkills: loaded.skills,
        availableSkills,
      });

      const unknown = await recordNewUnknowns(input, plan.unknown, (entry) => entry.skill);

      return { filePath: edit.filePath, plan: { ...plan, unknown } };
    }),
  );

  return toHookResult(
    buildEditOutput(input.harness, entries, {
      compacted: loaded.compacted,
      unknownKeys: parsed.unknownKeys,
    }),
  );
}

const PATH_GATED_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'Bash', 'apply_patch']);

interface ToolCallCheck extends RulesProject {
  readonly hookInput: HookInput;
  readonly toolName: string;
}

async function checkToolCall(check: ToolCallCheck): Promise<HookResult | null> {
  const parsedRules = parseSkillGateRules(check.rulesText);

  if (!parsedRules.ok) {
    // The hook matcher names only gated tools beside the path-gated ones, so a broken rules file
    // warns on each such call and lets it through.
    if (!PATH_GATED_TOOLS.has(check.toolName)) {
      return toHookResult(
        buildToolGateOutput(
          check.toolName,
          { missingSkills: [], missingReferences: [], unknown: [] },
          { rulesError: parsedRules.error },
        ),
      );
    }

    return null;
  }

  if (!parsedRules.tools.some((gate) => gate.tool === check.toolName)) {
    return null;
  }

  const loads = await readSessionLoads(check.hookInput);

  const plan = planToolGate({
    tools: parsedRules.tools,
    toolName: check.toolName,
    skillReadDirs: check.skillReadDirs,
    loads,
    availableSkills: await readSessionAvailableSkills(check.skillsDirs, loads),
    availableReferences: await readAvailableReferences(
      probeFile,
      check.projectDir,
      check.skillsDirs,
      parsedRules.tools,
    ),
  });

  const unknown = await recordNewUnknowns(check.hookInput, plan.unknown, (entry) =>
    entry.kind === 'skill' ? entry.name : null,
  );

  const context = {
    harness: check.hookInput.harness,
    compacted: loads.compacted,
    unknownKeys: parsedRules.unknownKeys,
  };

  return toHookResult(buildToolGateOutput(check.toolName, { ...plan, unknown }, context));
}

// Each harness blocks a call when the hook exits 2, and takes its stderr as the reason.
interface BashCheck extends RulesProject {
  readonly hookInput: HookInput;
  readonly command: string;
}

async function checkBash(check: BashCheck): Promise<HookResult> {
  const parsedRules = parseSkillGateRules(check.rulesText);

  if (!parsedRules.ok) {
    return ALLOW;
  }

  const snapshotPath = resolveSnapshotPath(check.hookInput);
  const git = simpleGit(check.projectDir);

  if (check.hookInput.event === 'PreToolUse') {
    if (snapshotPath !== null) {
      await writeGatedSnapshot(git, snapshotPath, check.projectDir, parsedRules.rules);
    }

    const commandOutput = await checkBashCommand(check, parsedRules.rules);

    return toHookResult(commandOutput);
  }

  if (snapshotPath === null) {
    return ALLOW;
  }

  const resultOutput = await checkBashResult(check, parsedRules.rules, {
    git,
    event: check.hookInput.event,
    snapshotPath,
  });

  return toHookResult(resultOutput);
}

function resolveSnapshotPath(hookInput: HookInput): string | null {
  if (typeof hookInput.toolUseID !== 'string' || !/^[\w-]+$/u.test(hookInput.toolUseID)) {
    return null;
  }

  const stateDir = resolveStateDir(hookInput);

  return stateDir === null ? null : path.join(stateDir, `${hookInput.toolUseID}.json`);
}

async function writeGatedSnapshot(
  git: SimpleGit,
  snapshotPath: string,
  projectDir: string,
  rules: SkillGateRules,
): Promise<void> {
  const snapshot = await readGatedSnapshot(git, projectDir, rules);

  if (snapshot === null) {
    return;
  }

  try {
    await mkdir(path.dirname(snapshotPath), { recursive: true });

    await Bun.write(snapshotPath, JSON.stringify(snapshot));
  } catch {
    await rm(snapshotPath, { force: true });
  }
}

async function readGatedSnapshot(
  git: SimpleGit,
  projectDir: string,
  rules: SkillGateRules,
): Promise<BashSnapshot | null> {
  try {
    const workTree = await readWorkTree(git, projectDir);

    if (workTree === null) {
      return null;
    }

    const hashes = await readFileHashes(
      readFileContent,
      projectDir,
      collectGatedProjectPaths(projectDir, rules, workTree.dirtyPaths),
    );

    return { kind: 'recorded', head: workTree.head, hashes };
  } catch (error) {
    if (error instanceof GitError) {
      return { kind: 'failed', error: error.message };
    }

    throw error;
  }
}

function collectGatedProjectPaths(
  projectDir: string,
  rules: SkillGateRules,
  absolutePaths: readonly string[],
): readonly string[] {
  return [...new Set(absolutePaths.map((entry) => toProjectPath(projectDir, entry)))].filter(
    (relativePath) =>
      !isOutsideProject(relativePath) && collectGateSkills(rules, relativePath).length > 0,
  );
}

async function checkBashCommand(
  check: BashCheck,
  rules: SkillGateRules,
): Promise<SkillGateHookOutput | null> {
  const written = collectWrittenPaths(check.command).map((entry) =>
    readWrittenPath(check.hookInput.cwd, entry),
  );

  const candidates = [...new Set(written)].filter(
    (entry) => !isOutsideProject(toProjectPath(check.projectDir, entry)),
  );

  if (candidates.length === 0) {
    return null;
  }

  const sessionLoads = await readSessionLoads(check.hookInput);
  const skills = await readSessionAvailableSkills(check.skillsDirs, sessionLoads);

  const bashPlan = planBashSkillGate({
    rules,
    paths: candidates.map((entry) => ({
      path: entry,
      relativePath: toProjectPath(check.projectDir, entry),
    })),
    loadedSkills: sessionLoads.skills,
    availableSkills: skills,
  });

  return buildBashSkillGateOutput(bashPlan.gatedPaths, bashPlan.missing, {
    harness: check.hookInput.harness,
    compacted: sessionLoads.compacted,
  });
}

// A `cp` or `mv` onto an existing directory writes the source's file name inside it.
function readWrittenPath(cwd: string, written: WrittenPath): string {
  const absolute = path.resolve(cwd, written.path);

  if (written.fileName === undefined) {
    return absolute;
  }

  const isDirectory = statSync(absolute, { throwIfNoEntry: false })?.isDirectory() === true;

  return isDirectory ? path.join(absolute, written.fileName) : absolute;
}

interface BashResult {
  readonly git: SimpleGit;
  readonly event: PostToolEvent;
  readonly snapshotPath: string;
}

async function checkBashResult(
  check: BashCheck,
  rules: SkillGateRules,
  result: BashResult,
): Promise<GateOutput | null> {
  const record = await readSnapshot(result.snapshotPath);

  await rm(result.snapshotPath, { force: true });

  const recordStep = pickRecordStep(record);

  if (recordStep.kind !== 'compare') {
    return runBashResultStep(check, rules, result, recordStep);
  }

  const comparison = await readComparison(check, rules, result, recordStep.recorded);

  return runBashResultStep(check, rules, result, pickComparisonStep(comparison));
}

async function readSnapshot(snapshotPath: string): Promise<BashSnapshot | null> {
  const text = await Bun.file(snapshotPath)
    .text()
    .catch(() => null);

  const value: unknown = text === null ? null : parseJSON(text);
  const parsed = bashSnapshotSchema.safeParse(value);

  return parsed.success ? parsed.data : null;
}

function parseJSON(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function runBashResultStep(
  check: BashCheck,
  rules: SkillGateRules,
  result: BashResult,
  step: BashResultStep,
): Promise<GateOutput | null> {
  return match(step)
    .returnType<Promise<GateOutput | null>>()
    .with({ kind: 'skip' }, () => Promise.resolve(null))
    .with({ kind: 'report' }, (report) =>
      Promise.resolve(buildBashCheckFailureOutput(result.event, report.error)),
    )
    .with({ kind: 'gate' }, (gate) => checkChangedPaths(check, rules, result, gate.changedPaths))
    .exhaustive();
}

async function checkChangedPaths(
  check: BashCheck,
  rules: SkillGateRules,
  result: BashResult,
  changedPaths: readonly string[],
): Promise<BashChangeHookOutput | null> {
  const sessionLoads = await readSessionLoads(check.hookInput);
  const skills = await readSessionAvailableSkills(check.skillsDirs, sessionLoads);

  const changePlan = planBashSkillGate({
    rules,
    paths: changedPaths.map((relativePath) => ({
      path: path.join(check.projectDir, relativePath),
      relativePath,
    })),
    loadedSkills: sessionLoads.skills,
    availableSkills: skills,
  });

  return buildBashChangeOutput(result.event, changePlan.gatedPaths, changePlan.missing, {
    harness: check.hookInput.harness,
    compacted: sessionLoads.compacted,
  });
}

async function readComparison(
  check: BashCheck,
  rules: SkillGateRules,
  result: BashResult,
  before: RecordedSnapshot,
): Promise<BashComparison> {
  try {
    const workTree = await readWorkTree(result.git, check.projectDir);

    if (workTree === null) {
      return { kind: 'no-work-tree' };
    }

    const range = pickCommitRange(before.head, workTree.head);

    const committed =
      range === null
        ? []
        : await readCommittedPaths(result.git, check.projectDir, range.from, range.to);

    const candidates = collectBashCandidates(
      before.hashes,
      collectGatedProjectPaths(check.projectDir, rules, [...workTree.dirtyPaths, ...committed]),
    );

    const after = await readFileHashes(readFileContent, check.projectDir, candidates.hashedPaths);
    const atHead = await readCommitHashes(result.git, before.head, candidates.cleanBefore);

    return { kind: 'compared', changedPaths: collectChangedPaths(before.hashes, atHead, after) };
  } catch (error) {
    if (error instanceof GitError) {
      return { kind: 'git-failed', error: error.message };
    }

    throw error;
  }
}
