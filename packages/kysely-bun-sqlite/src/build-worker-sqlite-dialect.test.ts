import { expect, onTestFinished, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import { toSettledResult } from '@zgeoff/std';
import { CompiledQuery, Kysely, sql } from 'kysely';
import { buildWorkerSQLiteDialect } from './build-worker-sqlite-dialect.ts';

interface Orchard {
  fruit: { name: string; weight: number };
}

function setupTest() {
  const pragmas = ['PRAGMA journal_mode = WAL', 'PRAGMA busy_timeout = 2000'];
  const directory = mkdtempSync(join(tmpdir(), 'orchard-'));

  const stack = new AsyncDisposableStack();

  onTestFinished(() => stack.disposeAsync());

  stack.defer(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  const filename = join(directory, 'fruit.db');
  const errors: Error[] = [];

  const dialect = buildWorkerSQLiteDialect({
    filename,
    create: true,
    pragmas,
    onWorkerError: (error) => {
      errors.push(error);
    },
  });

  const db = new Kysely<Orchard>({ dialect });

  stack.defer(() => db.destroy());

  const plant = () => sql`CREATE TABLE fruit (name TEXT UNIQUE, weight INTEGER)`.execute(db);

  return { db, dialect, filename, directory, plant, stack, errors };
}

test('it applies pragmas on the connection that serves queries', async () => {
  const ctx = setupTest();

  const result = await sql`PRAGMA busy_timeout`.execute(ctx.db);

  expect(result.rows).toStrictEqual([{ timeout: 2000 }]);
});

test('it keeps insert counts and row ids across the worker boundary', async () => {
  const ctx = setupTest();

  await ctx.plant();

  const result = await ctx.db
    .insertInto('fruit')
    .values({ name: 'pear', weight: 12 })
    .executeTakeFirstOrThrow();

  expect([result.numInsertedOrUpdatedRows, result.insertId]).toStrictEqual([1n, 1n]);
});

test('it returns binary data and keeps concurrent statements in order', async () => {
  const ctx = setupTest();

  const bytes = new Uint8Array([0, 19, 255]);

  const results = await ctx.db
    .transaction()
    .execute((trx) =>
      Promise.all([
        sql`SELECT ${bytes} AS data`.execute(trx),
        sql`SELECT ${42n} AS weight`.execute(trx),
      ]),
    );

  expect([results[0].rows, results[1].rows]).toStrictEqual([[{ data: bytes }], [{ weight: 42 }]]);
});

test('it rejects unsupported parameters before sending them to SQLite', async () => {
  const ctx = setupTest();

  await expect(sql`SELECT ${new Date(0)}`.execute(ctx.db)).rejects.toThrow(TypeError);
});

test('it preserves SQLite errors and rolls back a failed transaction', async () => {
  const ctx = setupTest();

  await ctx.plant();

  const insert = ctx.db.transaction().execute(async (trx) => {
    await trx.insertInto('fruit').values({ name: 'plum', weight: 10 }).execute();
    await trx.insertInto('fruit').values({ name: 'plum', weight: 11 }).execute();
  });

  const result = await toSettledResult(insert);

  expect(result).toMatchObject({
    status: 'rejected',
    reason: {
      code: 'SQLITE_CONSTRAINT_UNIQUE',
      errno: 2067,
      message: 'UNIQUE constraint failed: fruit.name',
    },
  });

  const fruit = await ctx.db.selectFrom('fruit').selectAll().execute();

  expect(fruit).toBeEmpty();
  expect(ctx.errors).toBeEmpty();
});

test('it lets the event loop release a competing write lock while SQLite waits', async () => {
  const ctx = setupTest();

  await ctx.plant();

  const holder = new Database(ctx.filename);

  ctx.stack.defer(() => {
    holder.close();
  });

  const driver = ctx.dialect.createDriver();

  ctx.stack.defer(() => driver.destroy());

  await driver.init();

  const connection = await driver.acquireConnection();

  ctx.stack.defer(() => driver.releaseConnection(connection));

  await connection.executeQuery(CompiledQuery.raw('SELECT 1'));

  holder.run('BEGIN IMMEDIATE');

  const writing = connection.executeQuery(CompiledQuery.raw("INSERT INTO fruit VALUES ('lime',2)"));

  await setImmediate();

  holder.run('ROLLBACK');

  await expect(writing).resolves.toMatchObject({ numAffectedRows: 1n });
});

test('it waits for a transaction before closing the worker and its database', async () => {
  const ctx = setupTest();

  await ctx.plant();

  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();

  const transaction = ctx.db.transaction().execute(async (trx) => {
    await trx.insertInto('fruit').values({ name: 'peach', weight: 8 }).execute();

    entered.resolve();

    await release.promise;
  });

  await entered.promise;

  const closing = ctx.db.destroy();

  await setImmediate();

  const status = Bun.peek.status(closing);

  release.resolve();

  await Promise.all([transaction, closing]);

  expect(ctx.errors).toBeEmpty();

  expect({ status, files: readdirSync(ctx.directory) }).toStrictEqual({
    status: 'pending',
    files: ['fruit.db'],
  });
});

test('it reports an error in a startup pragma and closes the database', async () => {
  const ctx = setupTest();

  const dialect = buildWorkerSQLiteDialect({
    filename: ctx.filename,
    create: true,
    pragmas: ['PRAGMA journal_mode=WAL', 'PRAGMA ='],
  });

  const db = new Kysely<Orchard>({ dialect });

  ctx.stack.defer(() => db.destroy());

  const failed = await toSettledResult(sql`SELECT 1`.execute(db));

  expect(failed).toMatchObject({ status: 'rejected', reason: { code: 'SQLITE_ERROR' } });

  await db.destroy();

  expect(readdirSync(ctx.directory)).toStrictEqual(['fruit.db']);
});

test('it lets a script exit after the worker replies to its last query', () => {
  const result = Bun.spawnSync(
    [
      process.execPath,
      '-e',
      `
    import { Kysely, sql } from 'kysely';
    import { buildWorkerSQLiteDialect } from './index.ts';
    const db = new Kysely({ dialect: buildWorkerSQLiteDialect({filename: ':memory:', create: undefined, pragmas: undefined}) });
    const result = await sql\`SELECT 42 AS answer\`.execute(db);
    console.log(result.rows[0].answer);
  `,
    ],
    { cwd: import.meta.dir, timeout: 3000 },
  );

  expect([result.exitCode, result.stdout.toString().trim()]).toStrictEqual([0, '42']);
});

test('it rejects pending and later queries after losing a worker without restarting it', () => {
  const result = Bun.spawnSync(
    [
      process.execPath,
      '-e',
      `
    import { Kysely, sql } from 'kysely';
    import { buildWorkerSQLiteDialect } from './index.ts';
    const errors = [];
    const db = new Kysely({dialect:buildWorkerSQLiteDialect({
      filename: ':memory:',
      onWorkerError: error => errors.push(error),
    })});
    process.once('worker', worker => worker.terminate());
    try {
      const first = await Promise.allSettled([sql\`SELECT 1\`.execute(db)]);
      const next = await Promise.allSettled([sql\`SELECT 2\`.execute(db)]);
      console.log(first[0].status, next[0].status, errors.length,
        errors[0] instanceof Error && errors[0] === first[0].reason && errors[0] === next[0].reason);
    } finally {
      await db.destroy();
    }
  `,
    ],
    { cwd: import.meta.dir, timeout: 3000 },
  );

  expect([result.exitCode, result.stdout.toString().trim()]).toStrictEqual([
    0,
    'rejected rejected 1 true',
  ]);
});

test('it reports an error followed by exit once even when the callback throws', () => {
  const result = Bun.spawnSync(
    [
      process.execPath,
      '-e',
      `
    import { Kysely, sql } from 'kysely';
    import { buildWorkerSQLiteDialect } from './index.ts';
    const errors = [];
    const db = new Kysely({dialect:buildWorkerSQLiteDialect({
      filename: ':memory:',
      onWorkerError: error => {
        errors.push(error.message);
        throw new Error('report failed');
      },
    })});
    let thread;
    process.once('worker', worker => { thread = worker; });
    await sql\`SELECT 1\`.execute(db);
    thread.emit('error', new Error('worker lost'));
    await db.destroy();
    console.log(JSON.stringify(errors));
  `,
    ],
    { cwd: import.meta.dir, timeout: 3000 },
  );

  expect([result.exitCode, result.stdout.toString().trim()]).toStrictEqual([0, '["worker lost"]']);
});
