import type { AnyProcedureContract } from '@orpc/contract';
import { getMcpToolMeta } from '@orpc/mcp';
import { isRecord } from '@zgeoff/std';

// The text an MCP tool of the procedure shows: its tool description, then the OpenAPI description,
// then the OpenAPI summary.
export function findDescription(procedure: AnyProcedureContract): string | undefined {
  const openAPI = procedure['~orpc'].meta['~openapi'];
  const fallbacks = isRecord(openAPI) ? [openAPI['description'], openAPI['summary']] : [];

  return [getMcpToolMeta(procedure)?.description, ...fallbacks].find(
    (text) => typeof text === 'string',
  );
}
