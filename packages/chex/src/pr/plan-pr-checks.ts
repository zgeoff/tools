import type { PrFlags, PrPlan } from './types.ts';

// Decides which checks a request runs. A create must give chex a title and a body to read; an edit
// checks only the text it sets.
export function planPrChecks(flags: PrFlags): PrPlan {
  if (flags.subcommand === 'edit') {
    return { kind: 'run', title: flags.title, body: flags.body };
  }

  const messages = [
    ...flags.textless.map(
      (flag) =>
        `pr create: --${flag} leaves the title or body out of what chex can read; drop it and write the text with --title and --body-file`,
    ),
    ...(flags.title === undefined
      ? ['pr create: add --title with the PR title, so that chex can check it']
      : []),
    ...(flags.body === undefined
      ? ['pr create: add --body-file with the PR body, or --body, so that chex can check it']
      : []),
  ];

  return messages.length > 0
    ? { kind: 'refused', messages }
    : { kind: 'run', title: flags.title, body: flags.body };
}
