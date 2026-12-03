import { parseChexArgs } from '../cli/parse-chex-args.ts';

export function collectSharedChecks(command: string | undefined): readonly string[] {
  if (command === undefined) {
    return [];
  }

  const words = command.trim().split(/\s+/u);
  const chexIndex = words.findIndex((word) => /(?:^|\/)chex$|^@zgeoff\/chex(?:@\S*)?$/u.test(word));

  if (chexIndex === -1) {
    return [];
  }

  const request = parseChexArgs(words.slice(chexIndex + 1));

  return request.kind === 'checks' ? request.names : [];
}
