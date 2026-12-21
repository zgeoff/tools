import { isRecord } from '../../../packages/std/src/guards/is-record.ts';

export interface BuildScriptSources {
  // The parsed root package.json.
  readonly manifest: unknown;

  // The parsed root lefthook.yml.
  readonly lefthook: unknown;
}

interface BuildRequirement {
  readonly script: string;

  // The first command of the script: the build that its last command needs.
  readonly firstCommand: string;

  // The script's last command, in full: the command that reads the built packages.
  readonly lastCommand: string;
}

const buildRequirements: readonly BuildRequirement[] = [
  {
    script: 'typecheck',
    firstCommand: 'chex ci-only typecheck -- bun run build',
    lastCommand: 'tsrs --fast -p .',
  },
  {
    script: 'lint:full',
    firstCommand: 'bun run build',
    lastCommand:
      'TSRS_FAST=1 oxlint --type-aware --type-check --report-unused-disable-directives-severity error',
  },
  { script: 'lint', firstCommand: 'bun run build:rig', lastCommand: 'chex ci-only lint -- oxlint' },
  { script: 'lint:fix', firstCommand: 'bun run build:rig', lastCommand: 'oxlint --fix' },
  { script: 'test', firstCommand: 'bun run build:rig', lastCommand: 'rig unit' },
  { script: 'test:related', firstCommand: 'bun run build:rig', lastCommand: 'rig related' },
  { script: 'test:browser', firstCommand: 'bun run build:rig', lastCommand: 'rig browser' },
  { script: 'test:e2e', firstCommand: 'bun run build:rig', lastCommand: 'rig e2e' },
  { script: 'test:host', firstCommand: 'bun run build:rig', lastCommand: 'rig host' },
];

// bun install builds no package, so each script and hook job that reads a package's dist/ builds it
// first. Each fault comes back as a sentence that names the fix.
export function collectBuildScriptFaults(sources: BuildScriptSources): readonly string[] {
  const scripts = pickStringRecord(sources.manifest, 'scripts');

  const faults = [
    ...collectPrepareFaults(scripts),
    ...collectPostinstallFaults(scripts),
    ...collectBuildCommandFaults(scripts),
    ...buildRequirements.flatMap((requirement) => collectScriptFaults(scripts, requirement)),
    ...collectLefthookFaults(sources.lefthook),
  ];

  return faults;
}

function pickStringRecord(value: unknown, key: string): Readonly<Record<string, string>> {
  const record = isRecord(value) ? value[key] : null;

  if (!isRecord(record)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(record).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    ),
  );
}

function collectPrepareFaults(scripts: Readonly<Record<string, string>>): readonly string[] {
  const prepare = scripts['prepare'] ?? '';

  return /\bbuild\b/u.test(prepare)
    ? [`prepare runs a build (${prepare}); bun install must build no package, so remove it`]
    : [];
}

// The hook stub in .claude/hooks/ loads agent-hooks' dist/, so postinstall builds that package.
const postinstall = '[ -n "$CI" ] || bun run build:agent-hooks';

function collectPostinstallFaults(scripts: Readonly<Record<string, string>>): readonly string[] {
  return scripts['postinstall'] === postinstall
    ? []
    : [`the postinstall script must be \`${postinstall}\`, because the hook stub loads its dist/`];
}

// The scripts that the requirements above run first, each of which must build what its readers
// load: build-if-missing.sh builds the named package when its dist/ is missing or stale.
const buildCommands: Readonly<Record<string, string>> = {
  build: "bun run --filter '*' build",
  'build:rig': 'bash scripts/src/build/build-if-missing.sh packages/rig @zgeoff/rig',
  'build:agent-hooks':
    'bash scripts/src/build/build-if-missing.sh packages/agent-hooks @zgeoff/agent-hooks',
};

function collectBuildCommandFaults(scripts: Readonly<Record<string, string>>): readonly string[] {
  return Object.entries(buildCommands).flatMap(([script, command]) =>
    scripts[script] === command
      ? []
      : [
          `the ${script} script must be \`${command}\`, because the scripts that run it read what it builds`,
        ],
  );
}

function collectScriptFaults(
  scripts: Readonly<Record<string, string>>,
  requirement: BuildRequirement,
): readonly string[] {
  const commands = (scripts[requirement.script] ?? '').split(' && ');
  const last = commands.at(-1) ?? '';

  if (commands[0] === requirement.firstCommand && last === requirement.lastCommand) {
    return [];
  }

  return [
    `the ${requirement.script} script must run \`${requirement.firstCommand}\` first and end with \`${requirement.lastCommand}\`, because it reads built packages`,
  ];
}

const preCommitLint =
  'bun run --silent build:rig && bunx oxlint --fix --no-error-on-unmatched-pattern {staged_files}';

const prePushBuild = 'bun run --silent build';

function collectLefthookFaults(lefthook: unknown): readonly string[] {
  const faults: string[] = [];

  if (!pickJobRuns(lefthook, 'pre-commit').includes(preCommitLint)) {
    faults.push(
      `the pre-commit oxlint job must run \`${preCommitLint}\`, because oxlint loads rig's dist/`,
    );
  }

  // Own pre-push jobs run before the baseline's, and its type-aware lint loads built packages.
  if (!pickJobRuns(lefthook, 'pre-push').includes(prePushBuild)) {
    faults.push(
      `the pre-push hook must hold a job that runs \`${prePushBuild}\`, because the baseline's type-aware lint loads built packages`,
    );
  }

  return faults;
}

function pickJobRuns(lefthook: unknown, hook: string): readonly string[] {
  const section = isRecord(lefthook) ? lefthook[hook] : null;
  const jobs = isRecord(section) ? section['jobs'] : null;

  if (!Array.isArray(jobs)) {
    return [];
  }

  return jobs.flatMap((job: unknown) =>
    isRecord(job) && typeof job['run'] === 'string'
      ? [job['run'].replaceAll(/\s+/gu, ' ').trim()]
      : [],
  );
}
