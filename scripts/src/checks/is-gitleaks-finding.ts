import { isRecord } from '../../../packages/std/src/guards/is-record.ts';
import { maxFileLength, maxRuleIdLength, unsafeCharacter } from './constants.ts';
import { hasOnlyKeys } from './has-only-keys.ts';
import type { GitleaksFinding } from './types.ts';

const commitPattern = /^[0-9a-f]{4,64}$/u;

export function isGitleaksFinding(value: unknown): value is GitleaksFinding {
  return (
    isRecord(value) &&
    hasOnlyKeys(value, ['file', 'startLine', 'ruleId', 'commit']) &&
    typeof value['file'] === 'string' &&
    value['file'] !== '' &&
    value['file'].length <= maxFileLength &&
    value['file'].isWellFormed() &&
    !unsafeCharacter.test(value['file']) &&
    typeof value['startLine'] === 'number' &&
    Number.isSafeInteger(value['startLine']) &&
    value['startLine'] >= 0 &&
    typeof value['ruleId'] === 'string' &&
    value['ruleId'] !== '' &&
    value['ruleId'].length <= maxRuleIdLength &&
    value['ruleId'].isWellFormed() &&
    !unsafeCharacter.test(value['ruleId']) &&
    typeof value['commit'] === 'string' &&
    commitPattern.test(value['commit'])
  );
}
