// @ts-check
// Bun embeds this file verbatim in compiled executables, so it must run without a loader.
import { Database } from 'bun:sqlite';
import { parentPort, workerData } from 'node:worker_threads';

if (parentPort === null) {
  throw new Error('SQLite requires a worker port');
}

const port = parentPort;

/** @type {unknown} */
const input = workerData;
if (
  !input ||
  typeof input !== 'object' ||
  !('filename' in input) ||
  typeof input.filename !== 'string'
) {
  throw new TypeError('Expected a SQLite filename');
}
const filename = input.filename;
const create = 'create' in input ? (input.create ?? false) : false;
const pragmas = 'pragmas' in input ? (input.pragmas ?? []) : [];
if (
  typeof create !== 'boolean' ||
  !Array.isArray(pragmas) ||
  !pragmas.every((pragma) => typeof pragma === 'string')
) {
  throw new TypeError('Invalid SQLite worker options');
}

const settings = { filename, create, pragmas };

/** @type {Database | undefined} */
let sqlite;

/** @type {(message: import('./types.ts').WorkerReply) => void} */
function reply(message) {
  port.postMessage(message, []);
}

/** @type {(statement: unknown) => void} */
function runStatement(statement) {
  if (statement === null) {
    sqlite?.close();

    // Closing the port alone leaves the worker running on Bun 1.3.
    process.exit(0);
  }

  if (
    typeof statement !== 'object' ||
    !('sql' in statement) ||
    typeof statement.sql !== 'string' ||
    !('bindings' in statement) ||
    !Array.isArray(statement.bindings)
  ) {
    throw new TypeError('Invalid SQLite statement');
  }
  try {
    if (sqlite === undefined) {
      const db = new Database(settings.filename, { create: settings.create });

      try {
        for (const pragma of settings.pragmas) {
          db.run(pragma);
        }
      } catch (error) {
        db.close();
        throw error;
      }
      sqlite = db;
    }
    const query = sqlite.query(statement.sql);
    if (query.columnNames.length > 0) {
      reply({ result: { rows: query.all(...statement.bindings) } });
      return;
    }
    const result = query.run(...statement.bindings);
    reply({
      result: {
        rows: [],
        numAffectedRows: BigInt(result.changes),
        insertId: BigInt(result.lastInsertRowid),
      },
    });
  } catch (error) {
    if (!(error instanceof Error)) {
      throw error;
    }
    reply({
      error: {
        name: error.name,
        message: error.message,
        ...('code' in error && typeof error.code === 'string' ? { code: error.code } : {}),
        ...('errno' in error && typeof error.errno === 'number' ? { errno: error.errno } : {}),
        ...('byteOffset' in error && typeof error.byteOffset === 'number'
          ? { byteOffset: error.byteOffset }
          : {}),
      },
    });
  }
}

port.on('messageerror', () => {
  throw new Error('Cannot read SQLite statement');
});
port.on('message', runStatement);
