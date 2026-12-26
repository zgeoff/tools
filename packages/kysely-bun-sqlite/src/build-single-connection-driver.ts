import { CompiledQuery } from 'kysely';
import type { DatabaseConnection, Driver } from 'kysely';

export function buildSingleConnectionDriver(
  connection: DatabaseConnection,
  close?: () => Promise<void>,
): Driver {
  // The driver's own turn chain exists only for the destroy() wait, because
  // Kysely calls destroy() outside RuntimeDriver's mutex.
  let turn: Promise<void> = Promise.resolve();
  let releaseTurn: (() => void) | undefined;

  const acquireConnection = async (): Promise<DatabaseConnection> => {
    const previous = turn;
    const next = Promise.withResolvers<void>();

    turn = next.promise;

    await previous;

    releaseTurn = next.resolve;

    return connection;
  };

  const releaseConnection = (): Promise<void> => {
    releaseTurn?.();

    return Promise.resolve();
  };

  return {
    init: () => Promise.resolve(),
    acquireConnection,
    beginTransaction: async (heldConnection) => {
      await heldConnection.executeQuery(CompiledQuery.raw('begin'));
    },
    commitTransaction: async (heldConnection) => {
      await heldConnection.executeQuery(CompiledQuery.raw('commit'));
    },
    rollbackTransaction: async (heldConnection) => {
      await heldConnection.executeQuery(CompiledQuery.raw('rollback'));
    },
    releaseConnection,

    destroy: async () => {
      await acquireConnection();

      try {
        await close?.();
      } finally {
        await releaseConnection();
      }
    },
  };
}
