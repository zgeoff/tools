import { join } from 'node:path';
import { nodeFileSystem } from '../ci/node-file-system.ts';
import type { RunCommand } from '../ci/run-command.ts';
import { runCommand } from '../ci/run-command.ts';
import { createGitHubClient } from './central/github-client.ts';
import { makeBlobReader } from './central/make-blob-reader.ts';
import { mintInstallationToken } from './central/mint-installation-token.ts';
import { parseRepoSubset } from './central/parse-repo-subset.ts';
import { parseSyncRegistry } from './central/parse-sync-registry.ts';
import { readAppSlug } from './central/read-app-slug.ts';
import { readInstalledRepos } from './central/read-installed-repos.ts';
import { readMainRegistry } from './central/read-main-registry.ts';
import { renderSyncSummary } from './central/render-sync-summary.ts';
import type { RepoSyncDependencies } from './central/run-repo-sync.ts';
import { runRepoSync } from './central/run-repo-sync.ts';
import { probePinnedSourcesChanged, readPinOrder } from './central/tools-checkout.ts';
import type { PinOrder, ToolsCheckout } from './central/tools-checkout.ts';
import type {
  AppCredentials,
  RegistryRepo,
  RepoSync,
  SyncRegistry,
  TokenMinter,
} from './central/types.ts';
import { parseSyncEntries } from './parse-sync-entries.ts';
import type { SyncEntry } from './parse-sync-entries.ts';

export interface CentralSyncOptions {
  // The checkout of zgeoff/tools at the synced commit, with its whole history.
  readonly cwd: string;

  // The checkout of zgeoff/skills for the retired-file cleanup, or null for none.
  readonly skillsCwd: string | null;

  // The step's env: SYNC_SHA, REPOS, EVENT and the App's client ID and private key.
  readonly env: Readonly<Record<string, string | undefined>>;

  readonly fetch: typeof fetch;
  readonly runCommand: RunCommand;
  readonly readText: (path: string) => Promise<string>;

  // The text of sync/repos.json at the tip of main, which may be newer than the synced commit.
  readonly readRegistry: () => Promise<string>;
  readonly readBytes: (path: string) => Promise<Uint8Array>;
  readonly appendText: (path: string, text: string) => Promise<void>;
  readonly readNowSeconds: () => number;
  readonly writeOutput: (text: string) => void;
}

// Syncs every central repo of the registry that is behind, and returns the exit code: 1 when any
// repo failed, after every repo had its turn.
export async function runCentralSync(options: Readonly<CentralSyncOptions>): Promise<number> {
  const syncSha = options.env['SYNC_SHA'] ?? '';
  const credentials = readCredentials(options.env);

  if (!/^[0-9a-f]{40}$/u.test(syncSha) || credentials === null) {
    options.writeOutput(
      '::error::SYNC_SHA must be a full commit ID, and the App key and client ID must be set\n',
    );

    return 1;
  }

  const inputs = await readInputs(options);

  if (inputs === null) {
    options.writeOutput('::error::sync/manifest.json or sync/repos.json breaks its contract\n');

    return 1;
  }

  const minter: TokenMinter = {
    fetch: options.fetch,
    credentials,
    readNowSeconds: options.readNowSeconds,
  };

  const slug = await readAppSlug(minter);

  // The commands that read the checkout get no App secret, only what they need to find git.
  const checkout: ToolsCheckout = {
    runCommand: options.runCommand,
    cwd: options.cwd,
    skillsCwd: options.skillsCwd,
    env: { PATH: options.env['PATH'], HOME: options.env['HOME'] },
  };

  const subset = parseRepoSubset(options.env['REPOS'] ?? '');

  const blobCache = new Map<string, Promise<Uint8Array>>();

  const shared = {
    checkout,
    readSource: options.readBytes,
    manifest: inputs.manifest,
    syncSha,
    marker: 'repo-sync delivers this file from zgeoff/tools',
    botLogin: `${slug}[bot]`,
    probePinStale: memoise((pin: string) => probePinnedSourcesChanged(checkout, pin, syncSha)),
    readPinOrder: memoise((pin: string): Promise<PinOrder> => readPinOrder(checkout, pin, syncSha)),
    writeOutput: options.writeOutput,
  };

  const registry = [...inputs.registry].toSorted(([left], [right]) => left.localeCompare(right));
  const results: RepoSync[] = [];

  for (const [repo, settings] of registry) {
    const skipped = pickSkipReason(repo, settings, subset);

    if (skipped !== null) {
      results.push({ repo, outcome: 'skipped', reason: skipped });
      continue;
    }

    const result = await syncRegistryRepo(options, minter, { repo, settings, blobCache, shared });

    results.push(result);
  }

  const isDaily = options.env['EVENT'] === 'schedule';
  const unlisted = isDaily ? await readUnlistedRepos(options, minter, inputs.registry) : [];

  for (const repo of unlisted) {
    options.writeOutput(
      `::warning::The sync App is installed on ${repo}, which sync/repos.json does not list.\n`,
    );
  }

  const summaryPath = options.env['GITHUB_STEP_SUMMARY'];

  if (summaryPath !== undefined && summaryPath !== '') {
    await options.appendText(summaryPath, renderSyncSummary({ results, unlisted }));
  }

  const failed = results.filter((result) => result.outcome === 'failed');

  if (failed.length > 0) {
    const names = failed.map((result) => result.repo).join(', ');

    options.writeOutput(`::error::These repos failed to sync: ${names}\n`);
  }

  return failed.length === 0 ? 0 : 1;
}

function readCredentials(env: Readonly<Record<string, string | undefined>>): AppCredentials | null {
  const clientID = env['REPO_SYNC_APP_CLIENT_ID'] ?? '';
  const privateKey = env['REPO_SYNC_APP_PRIVATE_KEY'] ?? '';

  return clientID === '' || privateKey === '' ? null : { clientID, privateKey };
}

async function readInputs(
  options: Readonly<CentralSyncOptions>,
): Promise<{ manifest: SyncEntry[]; registry: SyncRegistry } | null> {
  const manifestText = await options.readText('sync/manifest.json');
  const registryText = await options.readRegistry();

  const manifestValue: unknown = JSON.parse(manifestText);
  const registryValue: unknown = JSON.parse(registryText);
  const manifest = parseSyncEntries(manifestValue);
  const registry = parseSyncRegistry(registryValue);

  return manifest === null || registry === null ? null : { manifest, registry };
}

function memoise<Value>(read: (pin: string) => Promise<Value>): (pin: string) => Promise<Value> {
  const cache = new Map<string, Promise<Value>>();

  return (pin) => {
    const cached = cache.get(pin);

    if (cached !== undefined) {
      return cached;
    }

    const reading = read(pin);

    cache.set(pin, reading);

    return reading;
  };
}

function pickSkipReason(
  repo: string,
  settings: RegistryRepo,
  subset: readonly string[],
): 'not-central' | 'not-in-subset' | null {
  if (!settings.central) {
    return 'not-central';
  }

  return subset.length > 0 && !subset.includes(repo) ? 'not-in-subset' : null;
}

type SharedDependencies = Omit<RepoSyncDependencies, 'client' | 'blobs'>;

interface RegistryRepoSync {
  readonly repo: string;
  readonly settings: RegistryRepo;
  readonly blobCache: Map<string, Promise<Uint8Array>>;
  readonly shared: SharedDependencies;
}

const writePermissions = { contents: 'write', pull_requests: 'write', workflows: 'write' } as const;

// Mints a token for the repo alone, so a repo the App cannot reach fails by itself.
async function syncRegistryRepo(
  options: Readonly<CentralSyncOptions>,
  minter: TokenMinter,
  sync: Readonly<RegistryRepoSync>,
): Promise<RepoSync> {
  try {
    const minted = await mintInstallationToken(minter, {
      repo: sync.repo,
      permissions: writePermissions,
    });

    const client = createGitHubClient({ token: minted.token, fetch: options.fetch });
    const blobs = makeBlobReader(client, sync.repo, sync.blobCache);

    return await runRepoSync({ ...sync.shared, client, blobs }, sync.repo, sync.settings);
  } catch (error) {
    const reason = `cannot mint a token: ${error instanceof Error ? error.message : String(error)}`;

    options.writeOutput(`::error::${sync.repo}: ${reason}\n`);

    return { repo: sync.repo, outcome: 'failed', reason };
  }
}

// The repos the App is installed on that the registry lacks. A failed look is a warning only, since
// it changes no repo.
async function readUnlistedRepos(
  options: Readonly<CentralSyncOptions>,
  minter: TokenMinter,
  registry: SyncRegistry,
): Promise<string[]> {
  try {
    const installed = await readInstalledRepos(minter);

    return installed.filter((repo) => !registry.has(repo));
  } catch (error) {
    options.writeOutput(
      `::warning::Cannot list the repos the sync App is installed on: ${error instanceof Error ? error.message : String(error)}\n`,
    );

    return [];
  }
}

if (import.meta.main) {
  process.exitCode = await runCentralSync({
    cwd: process.cwd(),
    skillsCwd: join(process.cwd(), '.repo-sync-skills'),
    env: process.env,
    fetch,
    runCommand,
    readText: nodeFileSystem.readText,
    readRegistry: () =>
      readMainRegistry(runCommand, process.cwd(), {
        PATH: process.env['PATH'],
        HOME: process.env['HOME'],
      }),
    readBytes: nodeFileSystem.readBytes,
    appendText: nodeFileSystem.appendText,
    readNowSeconds: () => Math.floor(Date.now() / 1000),
    writeOutput: (text) => {
      process.stdout.write(text);
    },
  });
}
