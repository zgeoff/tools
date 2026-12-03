import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTempDir } from '@zgeoff/testing/fs';
import { createGitRepo, readGitEnv, runGit } from '@zgeoff/testing/git';

export interface StubToolsCheckout {
  readonly path: string;

  // The commit the run syncs, which the checkout holds.
  readonly commit: string;

  // The commit before it, which delivered a file that the manifest has since dropped.
  readonly olderCommit: string;

  // A commit after it, which a repo may already pin. It is the tip of main, so it holds the
  // registry; the synced commit holds an empty one.
  readonly newerCommit: string;

  // A checkout of zgeoff/skills, whose history holds the source of a skill file that the oldest
  // manifest delivered to .claude/skills/kettle/SKILL.md.
  readonly skillsPath: string;

  // The files a repo with no include or skip holds once it is synced.
  readonly desiredFiles: Readonly<Record<string, string>>;

  // The guard workflow as a repo holds it with the pin on the given commit.
  readonly readGuardText: (pin: string) => string;
}

const guardLines = [
  '# repo-sync delivers this file from zgeoff/tools',
  'name: Guard',
  'on: push',
  'jobs:',
  '  guard:',
];

const guardSource = [
  ...guardLines,
  '    uses: zgeoff/tools/.github/workflows/guard.yml@main',
  '',
].join('\n');

// A checkout of a small zgeoff/tools whose history holds an older manifest and a current one, with
// the two shell scripts of the retired-file cleanup and the block stripper. The checkout sits at
// the commit the run syncs, so a newer commit exists only in its history.
export async function createStubToolsCheckout(registry: unknown): Promise<StubToolsCheckout> {
  const scriptsFolder = join(import.meta.dir, '..');
  const retiredScript = readFileSync(join(scriptsFolder, 'remove-retired-sync-files.sh'), 'utf8');
  const blocksScript = readFileSync(join(scriptsFolder, 'remove-excluded-blocks.sh'), 'utf8');
  const env = readGitEnv(createTempDir('stub-tools-home').path);

  const skills = await createGitRepo(env, [
    { message: 'kettle skill', files: { 'skills/kettle/SKILL.md': '# Kettle\n' } },
  ]);

  const repo = await createGitRepo(env, [
    {
      message: 'oldest',
      files: {
        'sync/manifest.json': JSON.stringify(
          [
            {
              name: 'skill-kettle',
              description: 'The kettle skill',
              files: [
                {
                  repo: 'zgeoff/skills',
                  source: 'skills/kettle/SKILL.md',
                  target: '.claude/skills/kettle/SKILL.md',
                },
              ],
            },
          ],
          null,
          2,
        ),
      },
    },
    {
      message: 'older',
      files: {
        'sync/manifest.json': JSON.stringify(
          [entry('old-entry', 'sync/old.txt', 'old.txt')],
          null,
          2,
        ),
        'sync/old.txt': 'old text\n',
        '.bun-version': '1.0.0\n',
        'scripts/src/remove-retired-sync-files.sh': retiredScript,
        'scripts/src/remove-excluded-blocks.sh': blocksScript,
      },
    },
    {
      message: 'current',
      files: {
        'sync/manifest.json': JSON.stringify(
          [
            entry('editorconfig', 'sync/editorconfig', '.editorconfig'),
            entry('socket', 'sync/socket.yml', 'socket.yml'),
            entry('guard', 'sync/guard.yml', '.github/workflows/guard.yml'),
            entry('note', 'sync/note.md', '.claude/skills/note/SKILL.md'),
            entry('extra', 'sync/extra.txt', 'extra.txt', true),
          ],
          null,
          2,
        ),
        'sync/repos.json': '{}',
        'sync/old.txt': null,
        '.bun-version': '1.1.0\n',
        'sync/editorconfig': 'root = true\n',
        'sync/socket.yml': 'version: 2\n',
        'sync/guard.yml': guardSource,
        'sync/note.md': 'A note\n',
        'sync/extra.txt': 'extra\n',
      },
    },
    {
      message: 'newer',
      files: { 'NEWER.md': 'newer\n', 'sync/repos.json': JSON.stringify(registry) },
    },
  ]);

  const [, olderCommit = '', commit = '', newerCommit = ''] = repo.commits;

  await runGit(repo.path, env, ['update-ref', 'refs/remotes/origin/main', newerCommit]);
  await runGit(repo.path, env, ['checkout', '--quiet', '--detach', commit]);

  const desiredFiles = {
    '.editorconfig': 'root = true\n',
    'socket.yml': 'version: 2\n',
    '.github/workflows/guard.yml': readGuardText(commit),
    '.claude/skills/note/SKILL.md': 'A note\n',
  };

  return {
    path: repo.path,
    commit,
    olderCommit,
    newerCommit,
    skillsPath: skills.path,
    desiredFiles,
    readGuardText,
  };
}

function entry(name: string, source: string, target: string, optIn = false) {
  return { name, description: `The ${name} file`, optIn, files: [{ source, target }] };
}

function readGuardText(pin: string): string {
  return [
    ...guardLines,
    `    uses: zgeoff/tools/.github/workflows/guard.yml@${pin} # main`,
    '',
  ].join('\n');
}
