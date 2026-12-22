import { answerError } from './answer-error.ts';

export function answerReset(): Response {
  return answerError(503, 'The fake GitHub was reset after this request arrived');
}
