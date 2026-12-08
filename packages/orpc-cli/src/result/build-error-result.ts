import { COMMON_ERROR_STATUS_MAP, ORPCError } from '@orpc/client';
import { toFlagIssues } from '@zgeoff/gunshi-schema';
import type { FieldFlag, FlagIssue } from '@zgeoff/gunshi-schema';
import { isRecord } from '@zgeoff/std';
import { unavailableErrorCodes, unavailableStatuses } from '../constants.ts';
import type { CommandResult } from '../types.ts';

// The rows of the result table, from the top: the first that matches the error wins.
export function buildErrorResult(
  error: unknown,
  isConnectionError: (error: unknown) => boolean,
  fields: readonly FieldFlag[],
  wholeInputFlag?: string,
): CommandResult {
  const coded = findCodedError(error);
  const message = error instanceof Error ? error.message : String(error);

  if (coded?.code === 'BAD_REQUEST') {
    const issues = collectIssues(coded.data, fields, wholeInputFlag);

    return { kind: 'usage', message, ...(issues.length === 0 ? {} : { issues }) };
  }

  if (coded?.defined === true) {
    return buildRefusal(coded, message);
  }

  if (
    isConnectionError(error) ||
    (coded !== undefined && unavailableErrorCodes.includes(coded.code)) ||
    hasUnavailableStatus(error)
  ) {
    return { kind: 'unavailable', message };
  }

  const statuses: Readonly<Record<string, number>> = COMMON_ERROR_STATUS_MAP;

  const status =
    coded !== undefined && Object.hasOwn(statuses, coded.code) ? statuses[coded.code] : 0;

  if (coded !== undefined && status !== undefined && status >= 400 && status < 500) {
    return buildRefusal(coded, message);
  }

  return { kind: 'bug', message };
}

interface CodedError {
  code: string;
  defined: boolean;
  data: unknown;
}

// The fields are read as unknown values, since the class types its code and data as `any`.
function findCodedError(error: unknown): CodedError | undefined {
  if (!isORPCError(error) || !isRecord(error) || typeof error['code'] !== 'string') {
    return undefined;
  }

  return { code: error['code'], defined: error['defined'] === true, data: error['data'] };
}

function isORPCError(error: unknown): boolean {
  return error instanceof ORPCError;
}

// A caller who gave the whole input in one flag changes that flag, wherever the issue sits.
function collectIssues(
  data: unknown,
  fields: readonly FieldFlag[],
  wholeInputFlag: string | undefined,
): FlagIssue[] {
  const issues = isRecord(data) && Array.isArray(data['issues']) ? data['issues'] : [];

  const schemaIssues = issues.flatMap((issue: unknown) => {
    if (!isRecord(issue) || typeof issue['message'] !== 'string') {
      return [];
    }

    const segments: readonly unknown[] = Array.isArray(issue['path']) ? issue['path'] : [];

    return [{ path: segments.map((segment) => toKey(segment)), message: issue['message'] }];
  });

  return wholeInputFlag === undefined
    ? toFlagIssues(fields, schemaIssues)
    : toFlagIssues([], schemaIssues).map((issue) =>
        issue.path === undefined
          ? { flag: wholeInputFlag, message: issue.message }
          : { flag: wholeInputFlag, path: issue.path, message: issue.message },
      );
}

// A Standard Schema path segment is a key, or an object that holds one. Each segment keeps its
// place, so a key that is no text never hands its place to the next one.
function toKey(segment: unknown): PropertyKey {
  const key = isRecord(segment) ? segment['key'] : segment;

  return typeof key === 'number' || typeof key === 'symbol' ? key : String(key);
}

function buildRefusal(error: CodedError, message: string): CommandResult {
  return {
    kind: 'refused',
    code: error.code,
    message,
    ...(error.data === undefined ? {} : { data: error.data }),
  };
}

function hasUnavailableStatus(error: unknown): boolean {
  if (!isRecord(error)) {
    return false;
  }

  const response = error['response'];

  return [error['status'], isRecord(response) ? response['status'] : undefined].some(
    (status) => typeof status === 'number' && unavailableStatuses.includes(status),
  );
}
