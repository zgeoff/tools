import { isRecord } from '@zgeoff/std';
import { connectionErrorCodes } from '../constants.ts';

export function isConnectionError(error: unknown): boolean {
  if (!isRecord(error)) {
    return false;
  }

  const cause = error['cause'];

  return [error['code'], isRecord(cause) ? cause['code'] : undefined].some(
    (code) => typeof code === 'string' && connectionErrorCodes.includes(code),
  );
}
