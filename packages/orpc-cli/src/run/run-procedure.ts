// Calls the client's procedure at the router path. An oRPC client is a function at every level,
// and each property of it is the client of the next path segment.
export async function runProcedure(
  client: unknown,
  path: readonly string[],
  input: unknown,
): Promise<unknown> {
  let procedure: unknown = client;

  for (const segment of path) {
    procedure = isObject(procedure) ? Reflect.get(procedure, segment) : undefined;
  }

  if (!isProcedureClient(procedure)) {
    throw new TypeError(`The client has no procedure \`${path.join('.')}\`.`);
  }

  const output = await procedure(input);

  return output;
}

function isObject(value: unknown): value is object {
  return (typeof value === 'object' && value !== null) || typeof value === 'function';
}

function isProcedureClient(value: unknown): value is (input: unknown) => Promise<unknown> {
  return typeof value === 'function';
}
