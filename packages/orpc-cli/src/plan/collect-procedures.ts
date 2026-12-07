import { ProcedureContract } from '@orpc/contract';
import type { AnyProcedureContract } from '@orpc/contract';
import { isRecord } from '@zgeoff/std';

export interface ContractProcedure {
  path: readonly string[];
  procedure: AnyProcedureContract;
}

export function collectProcedures(
  contract: unknown,
  path: readonly string[] = [],
): ContractProcedure[] {
  if (contract instanceof ProcedureContract) {
    return [{ path, procedure: contract }];
  }

  if (!isRecord(contract)) {
    return [];
  }

  return Object.entries(contract).flatMap(([key, child]) =>
    collectProcedures(child, [...path, key]),
  );
}
