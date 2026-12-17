import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { $ } from 'bun';
import type { CommandResult } from '../ci/run-command.ts';

export interface StubPullRequestCall {
  // The file that holds the pull requests as a JSON list.
  readonly statePath: string;

  // The arguments after gh, such as ['pr', 'list', '--head', 'sync'].
  readonly args: readonly string[];

  // A test sets STUB_GH_AUTO_MERGE_REFUSAL to stand for a repo that refuses auto-merge.
  readonly env: Readonly<Record<string, string | undefined>>;
}

// Answers a gh call from the pull requests in the state file, and writes the state back when the
// call changes it. It runs in the caller's process, so a test starts no gh process of its own.
export async function answerStubPullRequestGH(call: StubPullRequestCall): Promise<CommandResult> {
  try {
    return await answerCall(call);
  } catch (error) {
    // The gh process would exit non-zero and print the error, so a caller gets a failed result as
    // it would from the process, never a rejection.
    return fail(1, `stub gh: ${error instanceof Error ? error.message : String(error)}\n`);
  }
}

const USAGE =
  'stub gh: supports only: gh pr list|create|edit|view|merge and gh api graphql, as run-stub-pull-request-gh.ts lists\n';

async function answerCall(call: StubPullRequestCall): Promise<CommandResult> {
  const parsed = parseCommandLine(call.args);

  if (parsed === null) {
    return fail(64, USAGE);
  }

  const stateText = await readFile(call.statePath, 'utf8');

  const state: unknown = JSON.parse(stateText);

  if (!isStubPullRequestList(state)) {
    return fail(1, `stub gh: ${call.statePath} holds no list of pull requests\n`);
  }

  const pulls = state;
  const [group, command, ...rest] = parsed.positionals;
  const flags = parsed.values;
  const flagNames = Object.keys(flags).toSorted().join(' ');
  const writeState = () => writeFile(call.statePath, `${JSON.stringify(pulls, null, 2)}\n`);

  if (group === 'api') {
    return answerGraphQL({ pulls, command, flags, flagNames, env: call.env, writeState });
  }

  if (group !== 'pr') {
    return fail(64, USAGE);
  }

  if (command === 'list' && rest.length === 0 && flagNames === 'head jq json state') {
    if (
      flags.state !== 'open' ||
      (flags.json !== 'number' && flags.json !== 'number,autoMergeRequest')
    ) {
      return fail(64, USAGE);
    }

    const open = pulls
      .filter((pull) => pull.head === flags.head)
      .map((pull) =>
        flags.json === 'number'
          ? { number: pull.number }
          : {
              number: pull.number,
              autoMergeRequest: pull.autoMerge === undefined ? null : { mergeMethod: 'SQUASH' },
            },
      );

    const listed = await $`jq -r ${flags.jq ?? ''} < ${Response.json(open)}`.text();

    return succeed(listed);
  }

  if (command === 'create' && rest.length === 0 && flagNames === 'base body head title') {
    if (pulls.some((pull) => pull.head === flags.head)) {
      return fail(
        1,
        `a pull request for branch "${flags.head}" into branch "${flags.base}" already exists\n`,
      );
    }

    const number = pulls.length + 1;

    pulls.push({
      number,
      base: flags.base ?? '',
      head: flags.head ?? '',
      title: flags.title ?? '',
      body: flags.body ?? '',
      state: 'open',
    });

    await writeState();

    return succeed(`https://github.com/example/repo/pull/${number}\n`);
  }

  if (command === 'edit' && rest.length === 1 && flagNames === 'body title') {
    const number = Number(rest[0]);
    const index = pulls.findIndex((pull) => pull.number === number);
    const pull = pulls[index];

    if (pull === undefined) {
      return fail(1, `no open pull request #${rest[0]}\n`);
    }

    pulls[index] = { ...pull, title: flags.title ?? '', body: flags.body ?? '' };

    await writeState();

    return succeed(`https://github.com/example/repo/pull/${number}\n`);
  }

  if (command === 'view' && rest.length === 1 && flagNames === 'jq json') {
    const pull = pulls.find((candidate) => candidate.number === Number(rest[0]));

    if (pull === undefined || flags.json !== 'id,baseRefName') {
      return fail(64, USAGE);
    }

    const viewed =
      await $`jq -r ${flags.jq ?? ''} < ${Response.json({ id: `PR_${pull.number}`, baseRefName: pull.base })}`.text();

    return succeed(viewed);
  }

  if (command === 'merge' && rest.length === 1 && flagNames === 'disable-auto') {
    const index = pulls.findIndex((pull) => pull.number === Number(rest[0]));
    const pull = pulls[index];

    if (pull === undefined) {
      return fail(1, `no open pull request #${rest[0]}\n`);
    }

    const { autoMerge: _autoMerge, ...withoutAutoMerge } = pull;

    pulls[index] = withoutAutoMerge;

    await writeState();

    return succeed('');
  }

  return fail(64, USAGE);
}

function parseCommandLine(args: readonly string[]) {
  try {
    return parseArgs({
      args: [...args],
      allowPositionals: true,
      strict: true,
      options: {
        base: { type: 'string' },
        body: { type: 'string' },
        'disable-auto': { type: 'boolean' },
        head: { type: 'string' },
        jq: { type: 'string' },
        field: { type: 'string', short: 'f', multiple: true },
        json: { type: 'string' },
        state: { type: 'string' },
        title: { type: 'string' },
      },
    });
  } catch {
    return null;
  }
}

function fail(exitCode: number, stderr: string): CommandResult {
  return { exitCode, stdout: '', stderr };
}

interface StubPullRequest {
  readonly number: number;
  readonly base: string;
  readonly head: string;
  readonly title: string;
  readonly body: string;
  readonly state: 'open';

  // Set while auto-merge is on, with the head commit it was turned on for.
  readonly autoMerge?: { readonly method: 'squash'; readonly head: string };
}

function isStubPullRequestList(value: unknown): value is StubPullRequest[] {
  return Array.isArray(value) && value.every((pull) => isStubPullRequest(pull));
}

function isStubPullRequest(value: unknown): value is StubPullRequest {
  return (
    typeof value === 'object' &&
    value !== null &&
    'number' in value &&
    typeof value.number === 'number' &&
    'base' in value &&
    typeof value.base === 'string' &&
    'head' in value &&
    typeof value.head === 'string' &&
    'title' in value &&
    typeof value.title === 'string' &&
    'body' in value &&
    typeof value.body === 'string' &&
    'state' in value &&
    value.state === 'open' &&
    (!('autoMerge' in value) || isStubAutoMerge(value.autoMerge))
  );
}

function isStubAutoMerge(value: unknown): value is StubPullRequest['autoMerge'] {
  return (
    typeof value === 'object' &&
    value !== null &&
    'method' in value &&
    value.method === 'squash' &&
    'head' in value &&
    typeof value.head === 'string'
  );
}

interface GraphQLCall {
  readonly pulls: StubPullRequest[];
  readonly command: string | undefined;
  readonly flags: { readonly field?: string[] };
  readonly flagNames: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly writeState: () => Promise<void>;
}

// Answers the enablePullRequestAutoMerge mutation, the one GraphQL call the stub answers.
async function answerGraphQL(call: GraphQLCall): Promise<CommandResult> {
  const fields = new Map(
    (call.flags.field ?? []).map((field) => [
      field.slice(0, field.indexOf('=')),
      field.slice(field.indexOf('=') + 1),
    ]),
  );

  const query = fields.get('query') ?? '';
  const index = call.pulls.findIndex((pull) => `PR_${pull.number}` === fields.get('pullRequestID'));
  const pull = call.pulls[index];

  if (
    call.command !== 'graphql' ||
    call.flagNames !== 'field' ||
    !query.includes('enablePullRequestAutoMerge') ||
    pull === undefined
  ) {
    return fail(64, USAGE);
  }

  const refusal = call.env['STUB_GH_AUTO_MERGE_REFUSAL'] ?? '';

  if (refusal !== '') {
    return fail(1, `${refusal}\n`);
  }

  call.pulls[index] = { ...pull, autoMerge: { method: 'squash', head: fields.get('head') ?? '' } };

  await call.writeState();

  return succeed('{"data":{"enablePullRequestAutoMerge":{"clientMutationId":null}}}\n');
}

function succeed(stdout: string): CommandResult {
  return { exitCode: 0, stdout, stderr: '' };
}
