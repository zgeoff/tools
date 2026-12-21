import { Database } from 'bun:sqlite';

// A real SQLite engine in memory. A test that needs a second connection, such
// as one that revokes from another process, passes a file path instead.
export function createTestDatabase(path = ':memory:'): Database {
  const database = new Database(path, { create: true });

  // A file database syncs to disk after every statement, and the migrations run dozens: the token
  // tests took 6 s with syncs and under 1 s without. A test never outlives a crash, so it needs none.
  database.run('PRAGMA synchronous = OFF');

  return database;
}
