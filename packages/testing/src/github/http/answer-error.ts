import type { components } from '@octokit/openapi-types';
import { answerJSON } from './answer-json.ts';

// GitHub's basic-error body.
export function answerError(
  status: number,
  message: string,
  headers: Readonly<Record<string, string>> = {},
): Response {
  const body: components['schemas']['basic-error'] = {
    message,
    documentation_url: 'https://docs.github.com/rest',
    status: String(status),
  };

  return answerJSON(body, status, headers);
}
