import type { z } from 'zod';

export interface GitHubClientOptions {
  readonly token: string;
  readonly fetch: typeof fetch;
}

export interface GitHubResponse {
  readonly status: number;
  readonly body: unknown;
}

export type GitHubMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

export interface GitHubClient {
  readonly request: (method: GitHubMethod, path: string, body?: unknown) => Promise<GitHubResponse>;
}

export class GitHubError extends Error {
  readonly status: number;

  constructor(method: string, path: string, status: number, body: unknown) {
    super(`${method} ${path} answered ${status}: ${JSON.stringify(body)}`);

    this.name = 'GitHubError';
    this.status = status;
  }
}

const apiURL = 'https://api.github.com';

export function createGitHubClient(options: Readonly<GitHubClientOptions>): GitHubClient {
  return {
    request: async (method, path, body) => {
      const response = await options.fetch(`${apiURL}${path}`, {
        method,
        headers: {
          accept: 'application/vnd.github+json',
          authorization: `Bearer ${options.token}`,
          'content-type': 'application/json',
          'x-github-api-version': '2022-11-28',
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });

      const text = await response.text();

      const parsed: unknown = text === '' ? null : JSON.parse(text);

      return { status: response.status, body: parsed };
    },
  };
}

export interface JSONRequest {
  readonly method: GitHubMethod;
  readonly path: string;
  readonly body?: unknown;
}

// Reads a resource that must exist; any other answer throws.
export function readJSON<Schema extends z.ZodType>(
  client: GitHubClient,
  path: string,
  schema: Schema,
): Promise<z.output<Schema>> {
  return sendJSON(client, { method: 'GET', path }, schema);
}

// Reads every page of a list, 100 at a time, until a page holds nothing. The server may cap a page
// below 100, so a short page does not end the list.
export async function readPages<Schema extends z.ZodType, Item>(
  client: GitHubClient,
  request: Readonly<PagesRequest<Schema, Item>>,
): Promise<Item[]> {
  const separator = request.path.includes('?') ? '&' : '?';
  const items: Item[] = [];

  for (let page = 1; ; page += 1) {
    const listed = await readJSON(
      client,
      `${request.path}${separator}per_page=100&page=${page}`,
      request.schema,
    );

    const picked = request.pickItems(listed);

    if (picked.length === 0) {
      return items;
    }

    items.push(...picked);
  }
}

export interface PagesRequest<Schema extends z.ZodType, Item> {
  readonly path: string;
  readonly schema: Schema;
  readonly pickItems: (page: z.output<Schema>) => readonly Item[];
}

// Reads a resource that may not exist: a 404 returns null.
export async function readOptionalJSON<Schema extends z.ZodType>(
  client: GitHubClient,
  path: string,
  schema: Schema,
): Promise<z.output<Schema> | null> {
  const response = await client.request('GET', path);

  if (response.status === 404) {
    return null;
  }

  if (response.status >= 300) {
    throw new GitHubError('GET', path, response.status, response.body);
  }

  return schema.parse(response.body);
}

export async function sendJSON<Schema extends z.ZodType>(
  client: GitHubClient,
  request: Readonly<JSONRequest>,
  schema: Schema,
): Promise<z.output<Schema>> {
  const response = await client.request(request.method, request.path, request.body);

  if (response.status >= 300) {
    throw new GitHubError(request.method, request.path, response.status, response.body);
  }

  return schema.parse(response.body);
}

// Runs a mutation or query of the GraphQL API, which answers 200 with an errors list on a failure.
export async function runGraphQL(
  client: GitHubClient,
  query: string,
  variables: Readonly<Record<string, unknown>>,
): Promise<unknown> {
  const response = await client.request('POST', '/graphql', { query, variables });

  const body = response.body;

  const hasErrors =
    typeof body === 'object' && body !== null && 'errors' in body && Array.isArray(body.errors);

  if (response.status >= 300 || hasErrors) {
    throw new GitHubError('POST', '/graphql', response.status, body);
  }

  return body;
}
