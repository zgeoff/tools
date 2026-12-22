import type { AnyProcedureContract } from '@orpc/contract';
import { isRecord } from '@zgeoff/std';

// The text an MCP tool of the procedure shows: its tool description, then the OpenAPI description,
// then the OpenAPI summary. The `getMcpToolMeta` helper of `@orpc/mcp` reads the same key, but
// importing it loads the MCP server into every CLI command.
export function findDescription(procedure: AnyProcedureContract): string | undefined {
  const tool = procedure['~orpc'].meta['~mcp/tool'];
  const openAPI = procedure['~orpc'].meta['~openapi'];

  return [
    ...(isRecord(tool) ? [tool['description']] : []),
    ...(isRecord(openAPI) ? [openAPI['description'], openAPI['summary']] : []),
  ].find((text) => typeof text === 'string');
}
