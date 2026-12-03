import { expect, test } from 'bun:test';
import { buildMockSyncEntry } from '../test-utils/build-mock-sync-entry.ts';
import type { SyncEntry } from './parse-sync-entries.ts';
import { pickSyncEntries } from './pick-sync-entries.ts';

// Each entry delivers a file of its own name, since the sync refuses two entries with one target.
function setupTest() {
  const helpers = {
    buildEntry: (overrides: Partial<SyncEntry> = {}): SyncEntry => {
      const name = overrides.name ?? buildMockSyncEntry().name;
      const files = [{ repo: 'zgeoff/tools', source: `sync/${name}`, target: name }] as const;

      return buildMockSyncEntry({ files, ...overrides });
    },
  };

  return helpers;
}

test('it refuses an include name that no opt-in entry holds, with its colons replaced', () => {
  const ctx = setupTest();

  const picked = pickSyncEntries({
    manifest: [
      ctx.buildEntry({ name: 'editorconfig' }),
      ctx.buildEntry({ name: 'workflow-demo', optIn: true }),
    ],
    repo: 'example/app',
    skip: '',
    include: 'workflow-demo, editorconfig,::ghost',
  });

  expect(picked).toStrictEqual({
    kind: 'refused',
    message: 'include lists no opt-in manifest entry: editorconfig,   ghost',
  });
});

test('it refuses a name that both skip and include list', () => {
  const ctx = setupTest();

  const picked = pickSyncEntries({
    manifest: [ctx.buildEntry({ name: 'workflow-demo', optIn: true })],
    repo: 'example/app',
    skip: 'workflow-demo',
    include: 'workflow-demo',
  });

  expect(picked).toStrictEqual({
    kind: 'refused',
    message: 'skip and include both list: workflow-demo',
  });
});

test('it leaves out a skipped entry and an opt-in entry that include does not list', () => {
  const ctx = setupTest();
  const editorconfig = ctx.buildEntry({ name: 'editorconfig' });

  const picked = pickSyncEntries({
    manifest: [
      editorconfig,
      ctx.buildEntry({
        name: 'socket',
        files: [{ repo: 'zgeoff/tools', source: 'sync/socket.yml', target: 'socket.yml' }],
      }),
      ctx.buildEntry({
        name: 'workflow-demo',
        files: [
          { repo: 'zgeoff/tools', source: 'sync/demo.yml', target: '.github/workflows/demo.yml' },
        ],
        optIn: true,
      }),
    ],
    repo: 'example/app',
    skip: 'socket',
    include: '',
  });

  expect(picked).toStrictEqual({ kind: 'picked', entries: [editorconfig] });
});

test('it takes each entry that a taken entry needs, and what that entry needs in turn', () => {
  const ctx = setupTest();
  const kettle = ctx.buildEntry({ name: 'skill-kettle', needs: ['skill-descaling'] });

  const descaling = ctx.buildEntry({
    name: 'skill-descaling',
    optIn: true,
    needs: ['skill-limescale'],
  });

  const limescale = ctx.buildEntry({ name: 'skill-limescale', optIn: true });

  const picked = pickSyncEntries({
    manifest: [kettle, descaling, limescale, ctx.buildEntry({ name: 'skill-teapot', optIn: true })],
    repo: 'example/app',
    skip: '',
    include: '',
  });

  expect(picked).toStrictEqual({ kind: 'picked', entries: [kettle, descaling, limescale] });
});

test('it takes each entry once when two entries need each other', () => {
  const ctx = setupTest();
  const kettle = ctx.buildEntry({ name: 'skill-kettle', optIn: true, needs: ['skill-teapot'] });
  const teapot = ctx.buildEntry({ name: 'skill-teapot', optIn: true, needs: ['skill-kettle'] });

  const picked = pickSyncEntries({
    manifest: [kettle, teapot],
    repo: 'example/app',
    skip: '',
    include: 'skill-teapot',
  });

  expect(picked).toStrictEqual({ kind: 'picked', entries: [kettle, teapot] });
});

test('it leaves out a needed entry that skip lists, and the entries only it needs', () => {
  const ctx = setupTest();
  const kettle = ctx.buildEntry({ name: 'skill-kettle', needs: ['skill-descaling'] });

  const picked = pickSyncEntries({
    manifest: [
      kettle,
      ctx.buildEntry({ name: 'skill-descaling', optIn: true, needs: ['skill-limescale'] }),
      ctx.buildEntry({ name: 'skill-limescale', optIn: true }),
    ],
    repo: 'example/app',
    skip: 'skill-descaling',
    include: '',
  });

  expect(picked).toStrictEqual({ kind: 'picked', entries: [kettle] });
});

test('it refuses a needs name that no manifest entry holds, with its colons replaced', () => {
  const ctx = setupTest();

  const picked = pickSyncEntries({
    manifest: [ctx.buildEntry({ name: 'skill-kettle', needs: ['::skill-ghost'] })],
    repo: 'example/app',
    skip: '',
    include: '',
  });

  expect(picked).toStrictEqual({
    kind: 'refused',
    message: 'needs lists no manifest entry: skill-kettle needs   skill-ghost',
  });
});

test('it refuses two taken entries that deliver one target, naming both', () => {
  const ctx = setupTest();

  const picked = pickSyncEntries({
    manifest: [
      ctx.buildEntry({
        name: 'workflow-old',
        files: [
          { repo: 'zgeoff/tools', source: 'sync/old.yml', target: '.github/workflows/p.yml' },
        ],
        optIn: true,
      }),
      ctx.buildEntry({
        name: 'workflow-new',
        files: [
          { repo: 'zgeoff/tools', source: 'sync/new.yml', target: '.github/workflows/p.yml' },
        ],
        optIn: true,
      }),
    ],
    repo: 'example/app',
    skip: '',
    include: 'workflow-old, workflow-new',
  });

  expect(picked).toStrictEqual({
    kind: 'refused',
    message:
      'two entries deliver the same file: .github/workflows/p.yml from workflow-old and workflow-new',
  });
});

test('it takes one of two entries that share a target when include lists only that one', () => {
  const ctx = setupTest();

  const next = ctx.buildEntry({
    name: 'workflow-new',
    files: [{ repo: 'zgeoff/tools', source: 'sync/new.yml', target: '.github/workflows/p.yml' }],
    optIn: true,
  });

  const picked = pickSyncEntries({
    manifest: [
      ctx.buildEntry({
        name: 'workflow-old',
        files: [
          { repo: 'zgeoff/tools', source: 'sync/old.yml', target: '.github/workflows/p.yml' },
        ],
        optIn: true,
      }),
      next,
    ],
    repo: 'example/app',
    skip: '',
    include: 'workflow-new',
  });

  expect(picked).toStrictEqual({ kind: 'picked', entries: [next] });
});

test('it takes both entries that share a target when one file leaves out the syncing repo', () => {
  const ctx = setupTest();

  const old = ctx.buildEntry({
    name: 'workflow-old',
    files: [
      {
        repo: 'zgeoff/tools',
        source: 'sync/old.yml',
        target: '.github/workflows/p.yml',
        except: ['Example/App'],
      },
    ],
    optIn: true,
  });

  const next = ctx.buildEntry({
    name: 'workflow-new',
    files: [{ repo: 'zgeoff/tools', source: 'sync/new.yml', target: '.github/workflows/p.yml' }],
    optIn: true,
  });

  const picked = pickSyncEntries({
    manifest: [old, next],
    repo: 'example/app',
    skip: '',
    include: 'workflow-old, workflow-new',
  });

  expect(picked).toStrictEqual({ kind: 'picked', entries: [old, next] });
});
