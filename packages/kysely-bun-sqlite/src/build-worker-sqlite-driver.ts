import { resolve } from 'node:path';
import { Worker } from 'node:worker_threads';
import { isRecord, toRows } from '@zgeoff/std';
import type { CompiledQuery, Driver, QueryResult } from 'kysely';
import { buildSingleConnectionDriver } from './build-single-connection-driver.ts';
import workerPath from './run-sqlite-worker.js' with { type: 'file' };
import { toBindings } from './to-bindings.ts';
import type { Statement, WorkerReply, WorkerSQLiteOptions } from './types.ts';

export function buildWorkerSQLiteDriver(options: WorkerSQLiteOptions): Driver {
  let session: ReturnType<typeof startWorker> | undefined;

  const runQuery = <R>(query: CompiledQuery): Promise<QueryResult<R>> => {
    const bindings = toBindings(query.parameters);

    session ??= startWorker(options);

    return readResult<R>(session.run({ sql: query.sql, bindings }));
  };

  return buildSingleConnectionDriver(
    {
      executeQuery: runQuery,
      streamQuery() {
        throw new Error('The bun:sqlite driver does not support streaming queries');
      },
    },
    () => session?.close() ?? Promise.resolve(),
  );
}

function startWorker(options: WorkerSQLiteOptions) {
  const worker = new Worker(resolve(import.meta.dir, workerPath), { workerData: options });

  const exited = Promise.withResolvers<void>();
  const pending: { request: PromiseWithResolvers<QueryResult<unknown>>; error: Error }[] = [];
  let failure: Error | undefined;

  // A lost reply may be a committed transaction. Never replay it on another connection.
  const fail = (error: Error) => {
    failure ??= error;

    for (const entry of pending.splice(0)) {
      entry.request.reject(failure);
    }
  };

  const stop = (cause: unknown) => {
    const error = cause instanceof Error ? cause : new Error('SQLite worker communication failed');

    fail(error);

    worker.unref();
  };

  worker.on('error', stop);
  worker.on('messageerror', stop);

  worker.on('exit', (code: unknown) => {
    fail(new Error(`SQLite worker exited with code ${String(code)}`));

    exited.resolve();
  });

  // The worker runs one statement at a time and replies in the order it receives them.
  worker.on('message', (reply: unknown) => {
    if (!isWorkerReply(reply)) {
      stop(new Error('Invalid SQLite worker reply'));

      return;
    }

    const entry = pending.shift();

    if (entry === undefined) {
      stop(new Error('Unexpected SQLite worker reply'));

      return;
    }

    if (pending.length === 0) {
      worker.unref();
    }

    if ('error' in reply) {
      entry.request.reject(Object.assign(entry.error, reply.error));
    } else {
      entry.request.resolve(reply.result);
    }
  });

  return {
    run: (statement: Statement) => {
      if (failure !== undefined) {
        throw failure;
      }

      const request = Promise.withResolvers<QueryResult<unknown>>();

      worker.postMessage(statement, []);
      worker.ref();
      pending.push({ request, error: new Error('SQLite query failed') });

      return request.promise;
    },
    close: async () => {
      if (failure !== undefined) {
        await worker.terminate();

        return;
      }

      worker.ref();
      worker.postMessage(null, []);

      await exited.promise;
    },
  };
}

function isWorkerReply(value: unknown): value is WorkerReply {
  if (!isRecord(value)) {
    return false;
  }

  const error = value['error'];

  if ('error' in value) {
    return (
      isRecord(error) &&
      typeof error['message'] === 'string' &&
      typeof error['name'] === 'string' &&
      (error['code'] === undefined || typeof error['code'] === 'string') &&
      (error['errno'] === undefined || typeof error['errno'] === 'number') &&
      (error['byteOffset'] === undefined || typeof error['byteOffset'] === 'number')
    );
  }

  const result = value['result'];

  return (
    isRecord(result) &&
    Array.isArray(result['rows']) &&
    (result['numAffectedRows'] === undefined || typeof result['numAffectedRows'] === 'bigint') &&
    (result['insertId'] === undefined || typeof result['insertId'] === 'bigint')
  );
}

async function readResult<R>(pending: Promise<QueryResult<unknown>>): Promise<QueryResult<R>> {
  const result = await pending;

  return { ...result, rows: toRows<R>(result.rows) };
}
