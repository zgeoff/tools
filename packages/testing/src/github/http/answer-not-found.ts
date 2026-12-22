import { answerError } from './answer-error.ts';

export function answerNotFound(): Response {
  return answerError(404, 'Not Found');
}
