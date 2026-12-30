import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { parseAgeGate } from '../../../packages/chex/src/dependency-gates/parse-age-gate.ts';
import { isRecord } from '../../../packages/std/src/guards/is-record.ts';
import { readOptionalText } from '../../../packages/std/src/io/read-optional-text.ts';
import { nodeFileSystem } from '../ci/node-file-system.ts';
import { runCommand } from '../ci/run-command.ts';
import type { CommandResult } from '../ci/run-command.ts';
import { buildAuditScript } from './build-audit-script.ts';
import { buildDateAfter } from './build-date-after.ts';
import { buildGateDate } from './build-gate-date.ts';
import { makePackageReleasesReader } from './make-package-releases-reader.ts';
import { parseAuditIgnores } from './parse-audit-ignores.ts';
import { parseAuditReport } from './parse-audit-report.ts';
import { parseAuditScript } from './parse-audit-script.ts';
import { parseJSONLine } from './parse-json-line.ts';
import { planAuditIgnores } from './plan-audit-ignores.ts';
import { renderAuditFixSummary } from './render-audit-fix-summary.ts';
import { renderAuditIgnores } from './render-audit-ignores.ts';
import { resolveFixPlan } from './resolve-fix-plan.ts';
import type {
  AuditIgnores,
  AuditReport,
  FixPlan,
  PackageReleasesRead,
  ReleaseAgeExclude,
} from './types.ts';
import { writeReleaseAgeExcludes } from './write-release-age-excludes.ts';

const ignoresPath = 'audit-ignores.json';
const bunfigTarget = { fileSystem: nodeFileSystem, bunfigPath: 'bunfig.toml' };

// Bun reads the same variable, so audit-fix reads publish times from the registry bun resolves.
const readPackageReleases = makePackageReleasesReader(
  fetch,
  (process.env['NPM_CONFIG_REGISTRY'] ?? 'https://registry.npmjs.org').replace(/\/$/u, ''),
);

export async function runAuditFix(argv: readonly string[]): Promise<void> {
  const args = parseArgs({
    args: [...argv],
    options: {
      'title-file': { type: 'string' },
      'body-file': { type: 'string' },
      'review-file': { type: 'string' },
      'pending-ignores': { type: 'string' },
      'expiry-days': { type: 'string', default: '30' },
    },
  });

  const titleFile = args.values['title-file'];
  const bodyFile = args.values['body-file'];
  const reviewFile = args.values['review-file'];
  const pendingPath = args.values['pending-ignores'];
  const expiryDays = Number(args.values['expiry-days']);

  if (
    titleFile === undefined ||
    bodyFile === undefined ||
    reviewFile === undefined ||
    !Number.isInteger(expiryDays) ||
    expiryDays < 1 ||
    expiryDays > 90
  ) {
    throw new Error(
      'usage: run-audit-fix.ts --title-file <path> --body-file <path> --review-file <path> [--pending-ignores <path>] [--expiry-days <1-90>]',
    );
  }

  requireAuditFix();

  const today = new Date().toISOString().slice(0, 10);

  const packageJSON = await readFile('package.json', 'utf8');

  const script = readAuditScript(packageJSON);
  const parsedScript = parseAuditScript(script);

  const ignores = await loadAuditIgnores(ignoresPath);

  const pending = pendingPath === undefined ? {} : await loadAuditIgnores(pendingPath);
  const latest = buildDateAfter(today, 90);
  const unmanagedIDs = parsedScript.ignoreIDs.filter((id) => !(id in ignores));

  const activeIDs = Object.entries(ignores)
    .filter(([, ignore]) => ignore.expires > today && ignore.expires <= latest)
    .map(([id]) => id);

  const flags = [...activeIDs, ...unmanagedIDs].map((id) => `--ignore=${id}`);

  const beforeRun = await runBun(['audit', '--json']);

  const before = parseJSONLine(beforeRun, 'bun audit --json', parseAuditReport);

  const resolved = await resolveFixPlan({
    ...bunfigTarget,
    flags,
    runBun,
    readPackageReleases,
    lockfilePath: 'bun.lock',
    today,
    nowMs: Date.now(),
  });

  const plan = resolved.plan;

  const bunfig = await readOptionalText('bunfig.toml');

  const gateSeconds = bunfig === undefined ? 0 : parseAgeGate(bunfig).seconds;

  const fixExcludes = await readReleaseAgeExcludes(plan, before, today, gateSeconds);

  const excludes = [...fixExcludes, ...resolved.excludes];

  const pruned = await writeReleaseAgeExcludes(bunfigTarget, excludes, today);

  const expiredExcludes = [...resolved.expiredExcludes, ...pruned];

  const reportRun = await runBun(['audit', '--json']);

  const report = parseJSONLine(reportRun, 'bun audit --json', parseAuditReport);

  const ignorePlan = planAuditIgnores({
    report,
    ignores,
    unmanagedIDs,
    plan,
    auditLevel: parsedScript.auditLevel,
    today,
    expiryDays,
    pending,
  });

  const nextIDs = [...Object.keys(ignorePlan.ignores), ...unmanagedIDs];
  const isScriptChanged = !hasSameIDs(parsedScript.ignoreIDs, nextIDs);
  const nextScript = isScriptChanged ? buildAuditScript(script, nextIDs) : script;
  const currentIgnores = existsSync(ignoresPath) ? ignores : undefined;

  await writeAuditIgnores(ignorePlan.ignores, currentIgnores);

  if (isScriptChanged) {
    await writeAuditScript(nextScript);
  }

  await runBun(nextScript.split(' ').slice(1), { check: true });

  const summary = renderAuditFixSummary({
    fixes: plan.fixes,
    excludes,
    expiredExcludes,
    added: ignorePlan.added,
    renewed: ignorePlan.renewed,
    removed: ignorePlan.removed,
  });

  await writeFile(titleFile, summary.title);
  await writeFile(bodyFile, summary.body);
  await writeFile(reviewFile, String(summary.needsReview));
}

function requireAuditFix(): void {
  const [major = 0, minor = 0] = Bun.version.split('.').map(Number);

  if (major < 1 || (major === 1 && minor < 4)) {
    throw new Error(
      `audit-fix needs bun audit fix, which Bun 1.4.0 added; this repo's .bun-version gives Bun ${Bun.version}`,
    );
  }
}

function readAuditScript(packageJSON: string): string {
  const parsed: unknown = JSON.parse(packageJSON);
  const scripts = isRecord(parsed) ? parsed['scripts'] : undefined;
  const audit = isRecord(scripts) ? scripts['audit'] : undefined;

  return typeof audit === 'string' ? audit : 'bun audit';
}

async function loadAuditIgnores(path: string): Promise<AuditIgnores> {
  if (!existsSync(path)) {
    return {};
  }

  const content = await readFile(path, 'utf8');

  const parsed: unknown = JSON.parse(content);

  return parseAuditIgnores(parsed);
}

interface RunBunOptions {
  // `bun audit` exits 1 while advisories remain, which the JSON runs expect.
  readonly check?: boolean;
}

// bun's stderr is captured for the errors that quote it, and still written to the job log.
async function runBun(
  args: readonly string[],
  options: RunBunOptions = {},
): Promise<CommandResult> {
  const run = await runCommand(['bun', ...args], { cwd: process.cwd(), env: process.env });

  process.stderr.write(run.stderr);

  if (options.check === true && run.exitCode !== 0) {
    process.stdout.write(run.stdout);
    throw new Error(`bun ${args.join(' ')} exited ${run.exitCode}`);
  }

  return run;
}

function readReleaseAgeExcludes(
  plan: FixPlan,
  before: AuditReport,
  today: string,
  gateSeconds: number,
): Promise<ReleaseAgeExclude[]> {
  const young = plan.fixes.filter((fix) => fix.newerThanMinimumReleaseAge);

  return Promise.all(
    young.map(async (fix) => {
      const publishedAt = await readPublishTime(fix.name, fix.to, today);

      return {
        kind: 'fix' as const,
        name: fix.name,
        version: fix.to,
        publishedOn: publishedAt.slice(0, 10),
        agesPastGateOn: buildGateDate(publishedAt, gateSeconds),
        advisories: (before[fix.name] ?? []).map(
          (advisory) => advisory.url.split('/').at(-1) ?? '',
        ),
      };
    }),
  );
}

async function readPublishTime(name: string, version: string, today: string): Promise<string> {
  const read: PackageReleasesRead = await readPackageReleases(name);

  return read.status === 'found' ? (read.releases.publishedAt[version] ?? today) : today;
}

function hasSameIDs(left: readonly string[], right: readonly string[]): boolean {
  const leftSet = new Set(left);
  const rightSet = new Set(right);

  return leftSet.size === rightSet.size && [...leftSet].every((id) => rightSet.has(id));
}

async function writeAuditIgnores(
  ignores: AuditIgnores,
  current: AuditIgnores | undefined,
): Promise<void> {
  const content = renderAuditIgnores(ignores, current);

  if (content !== undefined) {
    await writeFile(ignoresPath, content);
  }
}

async function writeAuditScript(script: string): Promise<void> {
  const packageJSON = await readFile('package.json', 'utf8');

  // A JSON round trip would reformat the rest of package.json, so the value is replaced in place.
  const entry = /(?<key>"audit"\s*:\s*)"(?:[^"\\]|\\.)*"/u;

  if (entry.test(packageJSON)) {
    await writeFile('package.json', packageJSON.replace(entry, `$<key>${JSON.stringify(script)}`));

    return;
  }

  const parsed: unknown = JSON.parse(packageJSON);

  if (!isRecord(parsed)) {
    throw new TypeError('package.json holds no object');
  }

  const scripts = isRecord(parsed['scripts']) ? parsed['scripts'] : {};

  await writeFile(
    'package.json',
    `${JSON.stringify({ ...parsed, scripts: { ...scripts, audit: script } }, null, 2)}\n`,
  );
}

if (import.meta.main) {
  await runAuditFix(process.argv.slice(2));
}
