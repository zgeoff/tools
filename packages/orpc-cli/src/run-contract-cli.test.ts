import { expect, expectTypeOf, test } from 'bun:test';
import { join } from 'node:path';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import { oc } from '@orpc/contract';
import type { AnyContractRouter, ContractRouterClient, SchemaIssue } from '@orpc/contract';
import { implement } from '@orpc/server';
import { RPCHandler } from '@orpc/server/fetch';
import type { FlagOverride, toFlagIssues } from '@zgeoff/gunshi-schema';
import { createTempDir } from '@zgeoff/testing/fs';
import { network } from '@zgeoff/tools-scripts/test-utils/mocks/network';
import type { ArgSchema } from 'gunshi';
import { HttpResponse, http } from 'msw';
import { z } from 'zod';
import { runContractCLI } from './run-contract-cli.ts';
import { createLibraryClient } from './test-utils/create-library-client.ts';
import type { LibraryClient } from './test-utils/create-library-client.ts';
import { libraryContract } from './test-utils/library-contract.ts';
import type { CLIConfig, CommandOverride, CommandResult, ContractCLIOptions } from './types.ts';

function setupTest() {
  const folder = createTempDir('orpc-cli').path;

  return {
    folder,
    client: createLibraryClient(),
    run: async <TContract extends AnyContractRouter>(
      options: Omit<ContractCLIOptions<TContract>, 'io' | 'version'>,
    ) => {
      const stdout: string[] = [];
      const stderr: string[] = [];

      const exitCode = await runContractCLI({
        ...options,
        version: '1.4.0',
        io: {
          writeStdout: (text) => {
            stdout.push(text);
          },
          writeStderr: (text) => {
            stderr.push(text);
          },
          readTextFile: (path) => Bun.file(path).text(),
        },
      });

      return { exitCode, stdout: stdout.join(''), stderr: stderr.join('') };
    },
  };
}

test('it types the override paths as the procedure paths of the contract', () => {
  expectTypeOf<keyof NonNullable<CLIConfig<typeof libraryContract>['overrides']>>().toEqualTypeOf<
    | 'book.add'
    | 'book.lendOut'
    | 'book.remove'
    | 'book.watch'
    | 'member.join'
    | 'shelf.count'
    | 'shelf.list'
  >();
});

test('it types the override fields as the fields of every input schema of the procedure', () => {
  type LendOverride = CommandOverride<typeof libraryContract, 'book.lendOut'>;

  expectTypeOf<NonNullable<LendOverride['positionals']>[number]>().toEqualTypeOf<
    'book' | 'member' | 'days' | 'note'
  >();

  expectTypeOf<keyof NonNullable<LendOverride['flags']>>().toEqualTypeOf<
    'book' | 'member' | 'days' | 'note'
  >();
});

test('it types the issues of zod and of Standard Schema as issues that map to flags', () => {
  expectTypeOf<z.core.$ZodIssue[]>().toExtend<Parameters<typeof toFlagIssues>[1]>();
  expectTypeOf<readonly SchemaIssue[]>().toExtend<Parameters<typeof toFlagIssues>[1]>();
});

test('it types the output of a formatter as the output of the procedure', () => {
  type LendOverride = CommandOverride<typeof libraryContract, 'book.lendOut'>;

  expectTypeOf<Parameters<NonNullable<LendOverride['human']>>[0]>().toEqualTypeOf<{
    book: string;
    member: string;
    days: number;
    note?: string | undefined;
  }>();
});

test('it types the overrides of a procedure with no input field as taking no field', () => {
  type ListOverride = CommandOverride<typeof libraryContract, 'shelf.list'>;

  type CountOverride = CommandOverride<typeof libraryContract, 'shelf.count'>;

  expectTypeOf<NonNullable<ListOverride['positionals']>[number]>().toBeNever();
  expectTypeOf<NonNullable<CountOverride['positionals']>[number]>().toBeNever();
  expectTypeOf<{ ghost: FlagOverride }>().not.toExtend<NonNullable<ListOverride['flags']>>();
  expectTypeOf<{ length: FlagOverride }>().not.toExtend<NonNullable<CountOverride['flags']>>();
});

test('it types a config as refusing a flag override of a procedure with no input', () => {
  expectTypeOf<{
    overrides: { 'shelf.list': { flags: { ghost: FlagOverride } } };
  }>().not.toExtend<Pick<CLIConfig<typeof libraryContract>, 'overrides'>>();
});

test('it types an override as taking a command of words', () => {
  expectTypeOf<{ command: readonly ['loans', 'new'] }>().toExtend<
    CommandOverride<typeof libraryContract, 'book.lendOut'>
  >();
});

test('it types a hidden override as taking no other field', () => {
  type LendOverride = CommandOverride<typeof libraryContract, 'book.lendOut'>;

  expectTypeOf<{ hidden: true }>().toExtend<LendOverride>();
  expectTypeOf<{ hidden: false }>().not.toExtend<LendOverride>();
  expectTypeOf<{ hidden: true; command: readonly string[] }>().not.toExtend<LendOverride>();
  expectTypeOf<{ hidden: true; positionals: readonly 'book'[] }>().not.toExtend<LendOverride>();
  expectTypeOf<{ hidden: true; flags: { note: FlagOverride } }>().not.toExtend<LendOverride>();
  expectTypeOf<{ hidden: true; human: () => string }>().not.toExtend<LendOverride>();
});

test('it types a config as refusing a hidden override beside another field', () => {
  expectTypeOf<{
    overrides: { 'book.lendOut': { hidden: true; positionals: readonly ['book'] } };
  }>().not.toExtend<Pick<CLIConfig<typeof libraryContract>, 'overrides'>>();
});

test('it gives a procedure the value of each flag, typed by the input, and prints its output as one line of JSON', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    client: ctx.client,
    argv: [
      'book',
      'add',
      '--title',
      'Dune',
      '--format',
      'paperback',
      '--signed',
      '--tags',
      'sf',
      '--tags',
      'classic',
      '--authors',
      '[{"name":"Frank Herbert"}]',
    ],
  });

  expect(run).toStrictEqual({
    exitCode: 0,
    stdout:
      '{"book":"b-1","title":"Dune","tags":["sf","classic"],"format":"paperback","signed":true,"authors":[{"name":"Frank Herbert"}]}\n',
    stderr: '',
  });
});

test.each([
  { kind: 'strings', flag: '--tags', input: { tags: [] } },
  { kind: 'numbers', flag: '--shelves', input: { shelves: [] } },
  { kind: 'choices', flag: '--formats', input: { formats: [] } },
])('it gives a procedure an empty list for a lone `[]` after a list flag of $kind', async (row) => {
  const ctx = setupTest();

  const filter = z.object({
    tags: z.array(z.string()).optional(),
    shelves: z.array(z.number().int()).optional(),
    formats: z.array(z.enum(['hardback', 'paperback'])).optional(),
  });

  const contract = { find: oc.input(filter).output(z.unknown()) };

  const run = await ctx.run({
    name: 'library',
    contract,
    client: { find: (input: unknown) => Promise.resolve(input) },
    argv: ['find', row.flag, '[]'],
  });

  expect(run).toStrictEqual({ exitCode: 0, stdout: `${JSON.stringify(row.input)}\n`, stderr: '' });
});

test('it names a command for a camelCase path segment in kebab case, with the fields of both input schemas', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    client: ctx.client,
    argv: ['book', 'lend-out', '--book', 'b-7', '--member', 'm-2', '--days', '3'],
  });

  expect(run).toStrictEqual({
    exitCode: 0,
    stdout: '{"book":"b-7","member":"m-2","days":3}\n',
    stderr: '',
  });
});

test('it takes the positionals, a short flag and a flag from a file that an override gives, less one trailing newline of the file', async () => {
  const ctx = setupTest();
  const notePath = join(ctx.folder, 'note.txt');

  await Bun.write(notePath, 'For the reading group.\n\n');

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    overrides: {
      'book.lendOut': {
        positionals: ['book', 'member'],
        flags: { days: { short: 'd' }, note: { fromFile: true } },
      },
    },
    client: ctx.client,
    argv: ['book', 'lend-out', 'b-7', 'm-2', '-d', '3', '--note-file', notePath],
  });

  expect(run).toStrictEqual({
    exitCode: 0,
    stdout: '{"book":"b-7","member":"m-2","days":3,"note":"For the reading group.\\n"}\n',
    stderr: '',
  });
});

test('it gives each word to the positional at its place in the override, whatever the order of the input', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    overrides: { 'book.lendOut': { positionals: ['member', 'book'] } },
    client: ctx.client,
    argv: ['book', 'lend-out', 'm-2', 'b-7'],
  });

  expect(run).toStrictEqual({
    exitCode: 0,
    stdout: '{"book":"b-7","member":"m-2","days":14}\n',
    stderr: '',
  });
});

test('it gives a word that starts with a dash to a positional after --', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    overrides: { 'book.lendOut': { positionals: ['book', 'member'] } },
    client: ctx.client,
    argv: ['book', 'lend-out', 'b-7', '--', '-m2'],
  });

  expect(run).toStrictEqual({
    exitCode: 0,
    stdout: '{"book":"b-7","member":"-m2","days":14}\n',
    stderr: '',
  });
});

test('it prints null for a procedure with no output', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    client: ctx.client,
    argv: ['book', 'remove', '--book', 'b-7'],
  });

  expect(run).toStrictEqual({ exitCode: 0, stdout: 'null\n', stderr: '' });
});

test('it calls a procedure with no input', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    client: ctx.client,
    argv: ['shelf', 'list'],
  });

  expect(run).toStrictEqual({ exitCode: 0, stdout: '["fiction","maps"]\n', stderr: '' });
});

test('it takes an input that is no object from --input', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    client: ctx.client,
    argv: ['shelf', 'count', '--input', '"fiction"'],
  });

  expect(run).toStrictEqual({ exitCode: 0, stdout: '7\n', stderr: '' });
});

test('it takes the whole input from --input, with no positional required', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    overrides: { 'book.lendOut': { positionals: ['book', 'member'] } },
    client: ctx.client,
    argv: ['book', 'lend-out', '--input', '{"book":"b-7","member":"m-2","days":21}'],
  });

  expect(run).toStrictEqual({
    exitCode: 0,
    stdout: '{"book":"b-7","member":"m-2","days":21}\n',
    stderr: '',
  });
});

test('it takes the whole input from the file of --input-file', async () => {
  const ctx = setupTest();
  const inputPath = join(ctx.folder, 'input.json');

  await Bun.write(inputPath, '{"title":"Dune","tags":[]}\n');

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    client: ctx.client,
    argv: ['book', 'add', '--input-file', inputPath],
  });

  expect(run).toStrictEqual({
    exitCode: 0,
    stdout: '{"book":"b-1","title":"Dune","tags":[]}\n',
    stderr: '',
  });
});

test.each([
  {
    problem: 'an undeclared flag',
    argv: ['book', 'lend-out', 'b-7', 'm-2', '--binding', 'cloth'],
    error: {
      message: '--binding: The command takes no such flag.',
      issues: [{ flag: '--binding', message: 'The command takes no such flag.' }],
    },
  },
  {
    problem: 'a flag with no value',
    argv: ['book', 'lend-out', 'b-7', 'm-2', '--days'],
    error: {
      message: '--days: Give it a number.',
      issues: [{ flag: '--days', message: 'Give it a number.' }],
    },
  },
  {
    problem: 'a flag given by its short name with no value',
    argv: ['book', 'lend-out', 'b-7', 'm-2', '-d'],
    error: {
      message: '-d: Give it a number.',
      issues: [{ flag: '-d', message: 'Give it a number.' }],
    },
  },
  {
    problem: 'text for a number flag given by its short name',
    argv: ['book', 'lend-out', 'b-7', 'm-2', '-d', 'many'],
    error: {
      message: '-d: Give it a number, not `many`.',
      issues: [{ flag: '-d', message: 'Give it a number, not `many`.' }],
    },
  },
  {
    problem: 'a string flag with no value',
    argv: ['book', 'add', '--title'],
    error: {
      message: "--title: Give it a value. Write `''` after it to pass an empty value.",
      issues: [
        {
          flag: '--title',
          message: "Give it a value. Write `''` after it to pass an empty value.",
        },
      ],
    },
  },
  {
    problem: 'a file flag with no value',
    argv: ['book', 'lend-out', 'b-7', 'm-2', '--note-file'],
    error: {
      message: '--note-file: Give it a value.',
      issues: [{ flag: '--note-file', message: 'Give it a value.' }],
    },
  },
  {
    problem: '--input with no value',
    argv: ['book', 'lend-out', '--input'],
    error: {
      message: '--input: Give it a value.',
      issues: [{ flag: '--input', message: 'Give it a value.' }],
    },
  },
  {
    problem: 'a missing positional',
    argv: ['book', 'lend-out', 'b-7'],
    error: {
      message: '<member>: Give this positional argument, as a word with no flag.',
      issues: [
        { positional: 'member', message: 'Give this positional argument, as a word with no flag.' },
      ],
    },
  },
  {
    problem: 'a word no positional takes',
    argv: ['book', 'lend-out', 'b-7', 'm-2', 'm-3'],
    error: {
      message: 'The command takes no argument `m-3`.',
      issues: [{ message: 'The command takes no argument `m-3`.' }],
    },
  },
  {
    problem: 'a single-value flag given twice',
    argv: ['book', 'lend-out', 'b-7', 'm-2', '--days', '3', '--days', '4'],
    error: {
      message: '--days: Give it once. Only a flag that takes a list can repeat.',
      issues: [
        { flag: '--days', message: 'Give it once. Only a flag that takes a list can repeat.' },
      ],
    },
  },
  {
    problem: 'text for a number flag',
    argv: ['book', 'lend-out', 'b-7', 'm-2', '--days', 'many'],
    error: {
      message: '--days: Give it a number, not `many`.',
      issues: [{ flag: '--days', message: 'Give it a number, not `many`.' }],
    },
  },
  {
    problem: 'text for a number flag by its short name, beside a number by its long name',
    argv: ['book', 'lend-out', 'b-7', 'm-2', '-d', 'many', '--days', '3'],
    error: {
      message: 'The command line has 2 problems.',
      issues: [
        { flag: '--days', message: 'Give it once. Only a flag that takes a list can repeat.' },
        { flag: '-d', message: 'Give it a number, not `many`.' },
      ],
    },
  },
  {
    problem: 'the same text for a number flag by its short name and by its long name',
    argv: ['book', 'lend-out', 'b-7', 'm-2', '-d', 'many', '--days', 'many'],
    error: {
      message: 'The command line has 3 problems.',
      issues: [
        { flag: '--days', message: 'Give it once. Only a flag that takes a list can repeat.' },
        { flag: '-d', message: 'Give it a number, not `many`.' },
        { flag: '--days', message: 'Give it a number, not `many`.' },
      ],
    },
  },
  {
    problem: 'an enum flag with no value',
    argv: ['book', 'add', '--title', 'Dune', '--format'],
    error: {
      message: '--format: Give it one of `hardback`, `paperback`.',
      issues: [{ flag: '--format', message: 'Give it one of `hardback`, `paperback`.' }],
    },
  },
  {
    problem: 'a value no enum choice matches',
    argv: ['book', 'add', '--title', 'Dune', '--format', 'scroll'],
    error: {
      message: '--format: Give it one of `hardback`, `paperback`, not `scroll`.',
      issues: [
        { flag: '--format', message: 'Give it one of `hardback`, `paperback`, not `scroll`.' },
      ],
    },
  },
  {
    problem: 'a value given to a boolean flag',
    argv: ['book', 'add', '--title', 'Dune', '--signed=false'],
    error: {
      message:
        '--signed: It takes no value. Write `--signed` to turn it on, or `--no-signed` to turn it off.',
      issues: [
        {
          flag: '--signed',
          message:
            'It takes no value. Write `--signed` to turn it on, or `--no-signed` to turn it off.',
        },
      ],
    },
  },
  {
    problem: 'a value that is no boolean given to a boolean flag',
    argv: ['book', 'add', '--title', 'Dune', '--signed=maybe'],
    error: {
      message:
        '--signed: It takes no value. Write `--signed` to turn it on, or `--no-signed` to turn it off.',
      issues: [
        {
          flag: '--signed',
          message:
            'It takes no value. Write `--signed` to turn it on, or `--no-signed` to turn it off.',
        },
      ],
    },
  },
  {
    problem: 'a value given to the negated form of a boolean flag',
    argv: ['book', 'add', '--title', 'Dune', '--no-signed=true'],
    error: {
      message:
        '--no-signed: It takes no value. Write `--signed` to turn it on, or `--no-signed` to turn it off.',
      issues: [
        {
          flag: '--no-signed',
          message:
            'It takes no value. Write `--signed` to turn it on, or `--no-signed` to turn it off.',
        },
      ],
    },
  },
  {
    problem: 'a value given to a boolean flag, and a later flag with no value',
    argv: ['book', 'add', '--signed=false', '--title'],
    error: {
      message: 'The command line has 2 problems.',
      issues: [
        {
          flag: '--title',
          message: "Give it a value. Write `''` after it to pass an empty value.",
        },
        {
          flag: '--signed',
          message:
            'It takes no value. Write `--signed` to turn it on, or `--no-signed` to turn it off.',
        },
      ],
    },
  },
  {
    problem: 'a value given to a boolean flag, and a later undeclared flag',
    argv: ['book', 'add', '--title', 'Dune', '--signed=false', '--binding', 'cloth'],
    error: {
      message: 'The command line has 2 problems.',
      issues: [
        {
          flag: '--signed',
          message:
            'It takes no value. Write `--signed` to turn it on, or `--no-signed` to turn it off.',
        },
        { flag: '--binding', message: 'The command takes no such flag.' },
      ],
    },
  },
  {
    problem: 'a value given to --help',
    argv: ['book', 'add', '--title', 'Dune', '--help=false'],
    error: {
      message: '--help: It takes no value. Write the flag alone.',
      issues: [{ flag: '--help', message: 'It takes no value. Write the flag alone.' }],
    },
  },
  {
    problem: 'a value given to --version',
    argv: ['book', 'add', '--title', 'Dune', '--version=false'],
    error: {
      message: '--version: It takes no value. Write the flag alone.',
      issues: [{ flag: '--version', message: 'It takes no value. Write the flag alone.' }],
    },
  },
  {
    problem: 'a value given to --help with no command',
    argv: ['--help=false'],
    error: {
      message: '--help: It takes no value. Write the flag alone.',
      issues: [{ flag: '--help', message: 'It takes no value. Write the flag alone.' }],
    },
  },
  {
    problem: 'a value given to --version with no command',
    argv: ['--version=false'],
    error: {
      message: '--version: It takes no value. Write the flag alone.',
      issues: [{ flag: '--version', message: 'It takes no value. Write the flag alone.' }],
    },
  },
  {
    problem: 'a value given to --help after a group word',
    argv: ['book', '--help=false'],
    error: {
      message: '--help: It takes no value. Write the flag alone.',
      issues: [{ flag: '--help', message: 'It takes no value. Write the flag alone.' }],
    },
  },
  {
    problem: 'a value given to -h',
    argv: ['book', 'add', '--title', 'Dune', '-h=false'],
    error: {
      message: '-h: It takes no value. Write the flag alone.',
      issues: [{ flag: '-h', message: 'It takes no value. Write the flag alone.' }],
    },
  },
  {
    problem: 'a flag and its file flag together',
    argv: ['book', 'lend-out', 'b-7', 'm-2', '--note', 'Soon', '--note-file', 'note.txt'],
    error: {
      message: '--note: Give it or --note-file, not both.',
      issues: [{ flag: '--note', message: 'Give it or --note-file, not both.' }],
    },
  },
  {
    problem: '--input with a positional',
    argv: ['book', 'lend-out', 'b-7', '--input', '{"book":"b-7","member":"m-2"}'],
    error: {
      message: '<book>: Leave it out. --input holds the whole input.',
      issues: [{ positional: 'book', message: 'Leave it out. --input holds the whole input.' }],
    },
  },
  {
    problem: '--input with a field flag',
    argv: ['book', 'lend-out', '--days', '3', '--input', '{"book":"b-7","member":"m-2"}'],
    error: {
      message: '--days: Leave it out. --input holds the whole input.',
      issues: [{ flag: '--days', message: 'Leave it out. --input holds the whole input.' }],
    },
  },
  {
    problem: '--input with --input-file',
    argv: ['book', 'lend-out', '--input', '{}', '--input-file', 'input.json'],
    error: {
      message: '--input: Give it or --input-file, not both.',
      issues: [{ flag: '--input', message: 'Give it or --input-file, not both.' }],
    },
  },
  {
    problem: '--input that holds no JSON',
    argv: ['book', 'lend-out', '--input', '{book'],
    error: {
      message: '--input: It holds no JSON.',
      issues: [{ flag: '--input', message: 'It holds no JSON.' }],
    },
  },
  {
    problem: '--input given twice',
    argv: ['book', 'lend-out', '--input', '{}', '--input', '{}'],
    error: {
      message: '--input: Give it once. Only a flag that takes a list can repeat.',
      issues: [
        { flag: '--input', message: 'Give it once. Only a flag that takes a list can repeat.' },
      ],
    },
  },
  {
    problem: '--input with a positional and a field flag',
    argv: ['book', 'lend-out', 'b-7', '--days', '3', '--input', '{"member":"m-2"}'],
    error: {
      message: 'The command line has 2 problems.',
      issues: [
        { positional: 'book', message: 'Leave it out. --input holds the whole input.' },
        { flag: '--days', message: 'Leave it out. --input holds the whole input.' },
      ],
    },
  },
  {
    problem: '--input with a field flag given by its short name',
    argv: ['book', 'lend-out', '-d', '3', '--input', '{"book":"b-7","member":"m-2"}'],
    error: {
      message: '-d: Leave it out. --input holds the whole input.',
      issues: [{ flag: '-d', message: 'Leave it out. --input holds the whole input.' }],
    },
  },
  {
    problem: '--input with --input-file and a field flag',
    argv: ['book', 'lend-out', '--input', '{}', '--input-file', 'input.json', '--days', '3'],
    error: {
      message: 'The command line has 2 problems.',
      issues: [
        { flag: '--input', message: 'Give it or --input-file, not both.' },
        { flag: '--days', message: 'Leave it out. --input holds the whole input.' },
      ],
    },
  },
  {
    problem: '--input with a field flag whose value gunshi refuses',
    argv: ['book', 'lend-out', '--input', '{}', '--days', 'many'],
    error: {
      message: 'The command line has 2 problems.',
      issues: [
        { flag: '--days', message: 'Leave it out. --input holds the whole input.' },
        { flag: '--days', message: 'Give it a number, not `many`.' },
      ],
    },
  },
  {
    problem: 'a flag with no value beside a flag and its file flag together',
    argv: ['book', 'lend-out', 'b-7', 'm-2', '--note', 'Soon', '--note-file', 'note.txt', '--days'],
    error: {
      message: 'The command line has 2 problems.',
      issues: [
        { flag: '--days', message: 'Give it a number.' },
        { flag: '--note', message: 'Give it or --note-file, not both.' },
      ],
    },
  },
  {
    problem: 'an undeclared flag after a group word',
    argv: ['book', '--binding'],
    error: {
      message: '--binding: The command takes no such flag.',
      issues: [{ flag: '--binding', message: 'The command takes no such flag.' }],
    },
  },
  {
    problem: '--input-file with a word after --',
    argv: ['book', 'lend-out', '--input-file', 'input.json', '--', 'b-7'],
    error: {
      message: 'Leave out `b-7`. --input-file holds the whole input.',
      issues: [{ message: 'Leave out `b-7`. --input-file holds the whole input.' }],
    },
  },
  {
    problem: 'an unknown command',
    argv: ['magazine', 'add'],
    error: { message: 'Command not found: magazine.' },
  },
  {
    problem: 'the command of a procedure whose output is an event iterator',
    argv: ['book', 'watch'],
    error: { message: 'Command not found: watch.' },
  },
  {
    problem: 'the --json flag',
    argv: ['shelf', 'list', '--json'],
    error: {
      message: '--json: The command takes no such flag.',
      issues: [{ flag: '--json', message: 'The command takes no such flag.' }],
    },
  },
  {
    problem: 'the --json flag beside an undeclared flag',
    argv: ['shelf', 'list', '--json', '--binding'],
    error: {
      message: 'The command line has 2 problems.',
      issues: [
        { flag: '--json', message: 'The command takes no such flag.' },
        { flag: '--binding', message: 'The command takes no such flag.' },
      ],
    },
  },
])('it exits 2 with a usage error for $problem', async (row) => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    overrides: {
      'book.lendOut': {
        positionals: ['book', 'member'],
        flags: { days: { short: 'd' }, note: { fromFile: true } },
      },
    },
    client: ctx.client,
    argv: row.argv,
  });

  expect(run).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr: `${JSON.stringify({ error: { kind: 'usage', ...row.error } })}\n`,
  });
});

test.each([
  { source: 'a flag', argv: ['--until', '2026-03-14T14:00:00+02:00'] },
  { source: '--input', argv: ['--input', '{"until":"2026-03-14T12:00:00Z"}'] },
  { source: 'the file of --input-file', argv: ['--input-file', 'hold.json'] },
])('it gives a procedure the date in $source, and prints a date as text', async (row) => {
  const ctx = setupTest();

  await Bun.write(join(ctx.folder, 'hold.json'), '{"until":"2026-03-14T12:00:00Z"}');

  const dates = z.object({ until: z.date() });
  const contract = { hold: oc.input(dates).output(dates) };
  const library = implement(contract);

  const handler = new RPCHandler(
    library.router({ hold: library.hold.handler((options) => options.input) }),
  );

  network.use(
    http.all('https://library.test/rpc/*', async (info) => {
      const handled = await handler.handle(info.request, { prefix: '/rpc' });

      return handled.response;
    }),
  );

  const argv = row.argv.map((word) => (word === 'hold.json' ? join(ctx.folder, word) : word));

  const run = await ctx.run({
    name: 'library',
    contract,
    client: createORPCClient<ContractRouterClient<typeof contract>>(
      new RPCLink({ origin: 'https://library.test', url: '/rpc' }),
    ),
    argv: ['hold', ...argv],
  });

  expect(run).toStrictEqual({
    exitCode: 0,
    stdout: '{"until":"2026-03-14T12:00:00.000Z"}\n',
    stderr: '',
  });
});

test('it exits 2 with the flag of a date that the text does not hold', async () => {
  const ctx = setupTest();
  const dates = z.object({ until: z.date() });
  const contract = { hold: oc.input(dates).output(dates) };
  const library = implement(contract);

  const handler = new RPCHandler(
    library.router({ hold: library.hold.handler((options) => options.input) }),
  );

  network.use(
    http.all('https://library.test/rpc/*', async (info) => {
      const handled = await handler.handle(info.request, { prefix: '/rpc' });

      return handled.response;
    }),
  );

  const run = await ctx.run({
    name: 'library',
    contract,
    client: createORPCClient<ContractRouterClient<typeof contract>>(
      new RPCLink({ origin: 'https://library.test', url: '/rpc' }),
    ),
    argv: ['hold', '--until', 'tomorrow'],
  });

  expect(run).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr:
      '{"error":{"kind":"usage","message":"Input validation failed","issues":[{"flag":"--until","message":"Invalid input: expected date, received string"}]}}\n',
  });
});

test('it exits 1 with the code and data of an error the procedure declares', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    client: ctx.client,
    argv: ['book', 'lend-out', '--book', 'b-on-loan', '--member', 'm-2'],
  });

  expect(run).toStrictEqual({
    exitCode: 1,
    stdout: '',
    stderr:
      '{"error":{"kind":"refused","code":"ON_LOAN","message":"The book is on loan.","data":{"due":"2026-03-14"}}}\n',
  });
});

test.each([
  { code: 'NOT_FOUND', book: 'b-missing', message: 'No book b-missing.' },
  { code: 'UNAUTHORIZED', book: 'b-locked', message: 'Log in first.' },
])('it exits 1 for an undeclared $code', async (row) => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    client: ctx.client,
    argv: ['book', 'lend-out', '--book', row.book, '--member', 'm-2'],
  });

  expect(run).toStrictEqual({
    exitCode: 1,
    stdout: '',
    stderr: `${JSON.stringify({ error: { kind: 'refused', code: row.code, message: row.message } })}\n`,
  });
});

test('it exits 2 with an issue that names the flag of each field the server refuses', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    client: ctx.client,
    argv: ['book', 'lend-out', '--book', 'b-7', '--member', 'm-2', '--days', '1.5'],
  });

  expect(run).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr:
      '{"error":{"kind":"usage","message":"Input validation failed","issues":[{"flag":"--days","message":"Invalid input: expected int, received number"}]}}\n',
  });
});

test('it exits 2 with --input as the flag, and the whole path, of a field the server refuses in the input of --input', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    client: ctx.client,
    argv: ['book', 'lend-out', '--input', '{"book":7,"member":"m-2"}'],
  });

  expect(run).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr:
      '{"error":{"kind":"usage","message":"Input validation failed","issues":[{"flag":"--input","path":["book"],"message":"Invalid input: expected string, received number"}]}}\n',
  });
});

test('it exits 2 with --input-file as the flag, and the whole path, of a field the server refuses in the input of the file', async () => {
  const ctx = setupTest();
  const path = join(ctx.folder, 'input.json');

  await Bun.write(path, '{"title":"Dune","authors":[{"name":3}]}');

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    client: ctx.client,
    argv: ['book', 'add', '--input-file', path],
  });

  expect(run).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr:
      '{"error":{"kind":"usage","message":"Input validation failed","issues":[{"flag":"--input-file","path":["authors",0,"name"],"message":"Invalid input: expected string, received number"}]}}\n',
  });
});

test('it exits 2 with the flag and the place inside its JSON text that the server refuses', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    client: ctx.client,
    argv: ['book', 'add', '--title', 'Dune', '--authors', '[{"name":"Frank"},{"name":3}]'],
  });

  expect(run).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr:
      '{"error":{"kind":"usage","message":"Input validation failed","issues":[{"flag":"--authors","path":[1,"name"],"message":"Invalid input: expected string, received number"}]}}\n',
  });
});

test.each([
  {
    problem: 'a flag the reader of the flags refuses',
    argv: ['book', 'add', '--title', 'Dune', '--title', 'Emma', '--human'],
    stderr: '--title: Give it once. Only a flag that takes a list can repeat.\n',
  },
  {
    problem: 'a flag gunshi refuses before the command runs',
    argv: ['book', 'add', '--human', '--binding', 'cloth'],
    stderr: '--binding: The command takes no such flag.\n',
  },
  {
    problem: 'a value of two lines that gunshi refuses',
    argv: [
      'book',
      'lend-out',
      '--book',
      'b-7',
      '--member',
      'm-2',
      '--days',
      'three\nor four',
      '--human',
    ],
    stderr: '--days: Give it a number, not `three or four`.\n',
  },
  {
    problem: 'a flag given by its short name that the reader of the flags refuses',
    argv: ['book', 'add', '--title', 'Dune', '-h=false', '--human'],
    stderr: '-h: It takes no value. Write the flag alone.\n',
  },
  {
    problem: 'two fields the server refuses, one inside JSON text',
    argv: ['book', 'add', '--authors', '[{"name":3}]', '--human'],
    stderr:
      '--title: Invalid input: expected string, received undefined\n--authors at 0.name: Invalid input: expected string, received number\n',
  },
])(
  'it prints each issue of a usage error on a line of stderr with --human, for $problem',
  async (row) => {
    const ctx = setupTest();

    const run = await ctx.run({
      name: 'library',
      contract: libraryContract,
      client: ctx.client,
      argv: row.argv,
    });

    expect(run).toStrictEqual({ exitCode: 2, stdout: '', stderr: row.stderr });
  },
);

test('it prints a refusal as JSON with --human', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    client: ctx.client,
    argv: ['book', 'lend-out', '--book', 'b-on-loan', '--member', 'm-2', '--human'],
  });

  expect(run).toStrictEqual({
    exitCode: 1,
    stdout: '',
    stderr:
      '{"error":{"kind":"refused","code":"ON_LOAN","message":"The book is on loan.","data":{"due":"2026-03-14"}}}\n',
  });
});

test('it exits 2 with no issues for a BAD_REQUEST the procedure declares', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    client: ctx.client,
    argv: ['member', 'join', '--name', 'taken'],
  });

  expect(run).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr: '{"error":{"kind":"usage","message":"The name is taken."}}\n',
  });
});

test('it exits 4 for an INTERNAL_SERVER_ERROR', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    client: ctx.client,
    argv: ['book', 'lend-out', '--book', 'b-broken', '--member', 'm-2'],
  });

  expect(run).toStrictEqual({
    exitCode: 4,
    stdout: '',
    stderr: '{"error":{"kind":"bug","message":"Internal Server Error"}}\n',
  });
});

test('it exits 3 for a 503 from a gateway that is no oRPC server', async () => {
  const ctx = setupTest();

  network.use(
    http.all('https://gateway.test/rpc/*', () =>
      HttpResponse.html('<h1>503 Service Unavailable</h1>', { status: 503 }),
    ),
  );

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    client: createORPCClient<LibraryClient>(
      new RPCLink({ origin: 'https://gateway.test', url: '/rpc' }),
    ),
    argv: ['shelf', 'list'],
  });

  expect(run).toStrictEqual({
    exitCode: 3,
    stdout: '',
    stderr: '{"error":{"kind":"unavailable","message":"Service Unavailable"}}\n',
  });
});

test('it exits 3 for a connection that the host refuses', async () => {
  const ctx = setupTest();
  const listener = Bun.listen({ hostname: '127.0.0.1', port: 0, socket: { data() {} } });
  const closedPort = listener.port;

  listener.stop(true);

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    client: createORPCClient<LibraryClient>(
      new RPCLink({ origin: `http://127.0.0.1:${closedPort}`, url: '/rpc' }),
    ),
    argv: ['shelf', 'list'],
  });

  expect(run).toStrictEqual({
    exitCode: 3,
    stdout: '',
    stderr: expect.stringContaining('{"error":{"kind":"unavailable","message":"'),
  });
});

test('it exits 3 for an error that the given connection test takes', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    client: ctx.client,
    isConnectionError: (error) => error instanceof Error && error.message === 'Log in first.',
    argv: ['book', 'lend-out', '--book', 'b-locked', '--member', 'm-2'],
  });

  expect(run).toStrictEqual({
    exitCode: 3,
    stdout: '',
    stderr: '{"error":{"kind":"unavailable","message":"Log in first."}}\n',
  });
});

test('it prints the text of the formatter of an override with --human', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    overrides: {
      'book.lendOut': { human: (output) => `Lent ${output.book} for ${output.days} days.` },
    },
    client: ctx.client,
    argv: ['book', 'lend-out', '--book', 'b-7', '--member', 'm-2', '--human'],
  });

  expect(run).toStrictEqual({ exitCode: 0, stdout: 'Lent b-7 for 14 days.\n', stderr: '' });
});

test('it prints each top-level field on a line with --human and no formatter', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    client: ctx.client,
    argv: ['book', 'add', '--title', 'Dune', '--tags', 'sf', '--human'],
  });

  expect(run).toStrictEqual({
    exitCode: 0,
    stdout: 'book: b-1\ntitle: Dune\ntags: ["sf"]\n',
    stderr: '',
  });
});

test('it prints an output that is no object as JSON with --human', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    client: ctx.client,
    argv: ['shelf', 'list', '--human'],
  });

  expect(run).toStrictEqual({ exitCode: 0, stdout: '["fiction","maps"]\n', stderr: '' });
});

test('it prints the result an extra command returns, and gives it the parsed values, the words and the client', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    extra: {
      'shelf audit': {
        description: 'Counts the shelves that hold books.',
        args: { shelf: { type: 'positional' }, deep: { type: 'boolean' } },
        run: async (context) => ({
          kind: 'ok',
          output: {
            values: context.values,
            positionals: context.positionals,
            shelves: await context.client.shelf.list(),
          },
        }),
      },
    },
    client: ctx.client,
    argv: ['shelf', 'audit', 'fiction', '--deep'],
  });

  expect(run).toStrictEqual({
    exitCode: 0,
    stdout:
      '{"values":{"shelf":"fiction","deep":true},"positionals":["fiction"],"shelves":["fiction","maps"]}\n',
    stderr: '',
  });
});

test('it prints the human text of an extra command with --human', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    extra: {
      login: {
        description: 'Saves a library card.',
        args: {},
        run: () => Promise.resolve({ kind: 'ok', output: { card: 'c-9' }, human: 'Saved c-9.' }),
      },
    },
    client: ctx.client,
    argv: ['login', '--human'],
  });

  expect(run).toStrictEqual({ exitCode: 0, stdout: 'Saved c-9.\n', stderr: '' });
});

test('it reads a file for an extra command through io', async () => {
  const ctx = setupTest();
  const cardPath = join(ctx.folder, 'card.txt');

  await Bun.write(cardPath, 'c-9');

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    extra: {
      login: {
        description: 'Saves a library card.',
        args: {},
        run: async (context) => ({
          kind: 'ok',
          output: { card: await context.readTextFile(cardPath) },
        }),
      },
    },
    client: ctx.client,
    argv: ['login'],
  });

  expect(run).toStrictEqual({ exitCode: 0, stdout: '{"card":"c-9"}\n', stderr: '' });
});

test('it prints a refusal that an extra command returns on stderr and exits 1', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    extra: {
      login: {
        description: 'Saves a library card.',
        args: {},
        run: () =>
          Promise.resolve({ kind: 'refused', code: 'CARD_EXPIRED', message: 'Renew the card.' }),
      },
    },
    client: ctx.client,
    argv: ['login'],
  });

  expect(run).toStrictEqual({
    exitCode: 1,
    stdout: '',
    stderr: '{"error":{"kind":"refused","code":"CARD_EXPIRED","message":"Renew the card."}}\n',
  });
});

test.each([
  {
    name: 'with its issues',
    result: {
      kind: 'usage',
      message: 'The card has 2 problems.',
      issues: [
        { flag: '--card', message: 'Give it 8 digits.' },
        { flag: '--profile', path: ['branch', 0], message: 'Name a branch that is open.' },
      ],
    },
    argv: ['login'],
    stderr:
      '{"error":{"kind":"usage","message":"The card has 2 problems.","issues":[{"flag":"--card","message":"Give it 8 digits."},{"flag":"--profile","path":["branch",0],"message":"Name a branch that is open."}]}}\n',
  },
  {
    name: 'with its issues, as readable lines with --human',
    result: {
      kind: 'usage',
      message: 'The card has 2 problems.',
      issues: [
        { flag: '--card', message: 'Give it 8 digits.' },
        { flag: '--profile', path: ['branch', 0], message: 'Name a branch that is open.' },
      ],
    },
    argv: ['login', '--human'],
    stderr: '--card: Give it 8 digits.\n--profile at branch.0: Name a branch that is open.\n',
  },
  {
    name: 'with an issue and a path key of two lines, as one line with --human',
    result: {
      kind: 'usage',
      message: 'The card has 1 problem.',
      issues: [
        {
          flag: '--profile',
          path: ['east\nwing'],
          message: 'Name a branch that is open.\nThe east wing is closed.',
        },
      ],
    },
    argv: ['login', '--human'],
    stderr: '--profile at east wing: Name a branch that is open. The east wing is closed.\n',
  },
  {
    name: 'with no issues and a message of two lines, as one line with --human',
    result: { kind: 'usage', message: 'Log out first.\nThen log in again.' },
    argv: ['login', '--human'],
    stderr: 'Log out first. Then log in again.\n',
  },
  {
    name: 'with no issues',
    result: { kind: 'usage', message: 'Log out first.' },
    argv: ['login'],
    stderr: '{"error":{"kind":"usage","message":"Log out first."}}\n',
  },
  {
    name: 'with no issues, as its message with --human',
    result: { kind: 'usage', message: 'Log out first.' },
    argv: ['login', '--human'],
    stderr: 'Log out first.\n',
  },
] as const)(
  'it prints a usage result that an extra command returns $name, and exits 2',
  async (row) => {
    const ctx = setupTest();

    const run = await ctx.run({
      name: 'library',
      contract: libraryContract,
      extra: {
        login: {
          description: 'Saves a library card.',
          args: {},
          run: () => Promise.resolve(row.result),
        },
      },
      client: ctx.client,
      argv: row.argv,
    });

    expect(run).toStrictEqual({ exitCode: 2, stdout: '', stderr: row.stderr });
  },
);

test('it names no flag in the issues of an input that a client of an extra command has refused', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    extra: {
      lend: {
        description: 'Lends a book.',
        args: {},
        run: async (context) => ({
          kind: 'ok',
          output: await context.client.book.lendOut({ book: 'b-7', member: 'm-2', days: 1.5 }),
        }),
      },
    },
    client: ctx.client,
    argv: ['lend'],
  });

  expect(run).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr:
      '{"error":{"kind":"usage","message":"Input validation failed","issues":[{"path":["days"],"message":"Invalid input: expected int, received number"}]}}\n',
  });
});

test('it maps an error that an extra command throws as it maps a procedure error', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    extra: {
      borrow: {
        description: 'Lends the book of the day.',
        args: {},
        run: async (context) => ({
          kind: 'ok',
          output: await context.client.book.lendOut({ book: 'b-on-loan', member: 'm-2' }),
        }),
      },
    },
    client: ctx.client,
    argv: ['borrow'],
  });

  expect(run).toStrictEqual({
    exitCode: 1,
    stdout: '',
    stderr:
      '{"error":{"kind":"refused","code":"ON_LOAN","message":"The book is on loan.","data":{"due":"2026-03-14"}}}\n',
  });
});

test('it exits 2 for a word an extra command does not take', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    extra: {
      login: {
        description: 'Saves a library card.',
        args: {},
        run: () => Promise.resolve({ kind: 'ok', output: null }),
      },
    },
    client: ctx.client,
    argv: ['login', 'again'],
  });

  expect(run).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr:
      '{"error":{"kind":"usage","message":"Unexpected positional argument: again.","issues":[{"message":"Unexpected positional argument: again."}]}}\n',
  });
});

test.each([
  { flag: 'note-file', words: ['b-7', 'm-2'], file: 'note.txt' },
  { flag: 'input-file', words: [], file: 'input.json' },
])('it exits 2 and names the path for a missing file given to --$flag', async (row) => {
  const ctx = setupTest();
  const path = join(ctx.folder, row.file);

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    overrides: {
      'book.lendOut': { positionals: ['book', 'member'], flags: { note: { fromFile: true } } },
    },
    client: ctx.client,
    argv: ['book', 'lend-out', ...row.words, `--${row.flag}`, path],
  });

  expect(run).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr: `${JSON.stringify({
      error: {
        kind: 'usage',
        message: `--${row.flag}: Can't read the file ${path}.`,
        issues: [{ flag: `--${row.flag}`, message: `Can't read the file ${path}.` }],
      },
    })}\n`,
  });
});

test.each([
  {
    problem: 'a single-value flag given twice',
    argv: ['login', '--name', 'ada', '--name', 'grace'],
    error: {
      message: '--name: Give it once. Only a flag that takes a list can repeat.',
      issues: [
        { flag: '--name', message: 'Give it once. Only a flag that takes a list can repeat.' },
      ],
    },
  },
  {
    problem: 'a value given to a boolean flag',
    argv: ['login', '--force=false'],
    error: {
      message: '--force: It takes no value. Write `--force` alone.',
      issues: [{ flag: '--force', message: 'It takes no value. Write `--force` alone.' }],
    },
  },
  {
    problem: 'a value given to a boolean flag named in camel case',
    argv: ['login', '--dry-run=false'],
    error: {
      message: '--dry-run: It takes no value. Write `--dry-run` alone.',
      issues: [{ flag: '--dry-run', message: 'It takes no value. Write `--dry-run` alone.' }],
    },
  },
  {
    problem: 'a value given to --help',
    argv: ['login', '--help=false'],
    error: {
      message: '--help: It takes no value. Write the flag alone.',
      issues: [{ flag: '--help', message: 'It takes no value. Write the flag alone.' }],
    },
  },
  {
    problem: 'a value given to --version',
    argv: ['login', '--version=false'],
    error: {
      message: '--version: It takes no value. Write the flag alone.',
      issues: [{ flag: '--version', message: 'It takes no value. Write the flag alone.' }],
    },
  },
  {
    problem: 'a value given to --human',
    argv: ['login', '--human=false'],
    error: {
      message: '--human: It takes no value. Write `--human` alone.',
      issues: [{ flag: '--human', message: 'It takes no value. Write `--human` alone.' }],
    },
  },
  {
    problem: 'a word after -- that no positional takes',
    argv: ['login', '--', 'again'],
    error: {
      message: 'The command takes no argument `again`.',
      issues: [{ message: 'The command takes no argument `again`.' }],
    },
  },
])('it exits 2 and runs no extra command for $problem', async (row) => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    extra: {
      login: {
        description: 'Saves a library card.',
        args: {
          name: { type: 'string' },
          force: { type: 'boolean' },
          dryRun: { type: 'boolean', toKebab: true },
        },
        run: (context) => Promise.resolve({ kind: 'ok', output: context.values }),
      },
    },
    client: ctx.client,
    argv: row.argv,
  });

  expect(run).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr: `${JSON.stringify({ error: { kind: 'usage', ...row.error } })}\n`,
  });
});

test.each([
  {
    problem: 'a short flag with no value whose letter names a positional too',
    argv: ['shelve', 'aisle-4', '-n'],
    issue: { flag: '-n', message: 'Give it a value.' },
    line: '-n: Give it a value.',
  },
  {
    problem: 'an unknown flag that a positional shares its name with',
    argv: ['shelve', 'aisle-4', '--shelf'],
    issue: { flag: '--shelf', message: 'The command takes no such flag.' },
    line: '--shelf: The command takes no such flag.',
  },
  {
    problem: 'a long flag of one letter with no value',
    argv: ['shelve', 'aisle-4', '--x'],
    issue: { flag: '--x', message: 'Give it a value.' },
    line: '--x: Give it a value.',
  },
  {
    problem: 'a missing positional named in camel case',
    argv: ['shelve'],
    issue: {
      positional: 'shelfName',
      message: 'Give this positional argument, as a word with no flag.',
    },
    line: '<shelfName>: Give this positional argument, as a word with no flag.',
  },
])('it names the flag or the positional of $problem', async (row) => {
  const ctx = setupTest();
  const letter = 'n';
  const longLetter = 'x';

  const options = {
    name: 'library',
    contract: libraryContract,
    extra: {
      shelve: {
        description: 'Puts a book on a shelf.',
        args: {
          shelfName: { type: 'positional' },
          [letter]: { type: 'positional', required: false },
          shelf: { type: 'positional', required: false },
          note: { type: 'string', short: letter },
          [longLetter]: { type: 'string' },
        },
        run: (): Promise<CommandResult> => Promise.resolve({ kind: 'ok', output: null }),
      },
    },
    client: ctx.client,
  } as const;

  const json = await ctx.run({ ...options, argv: row.argv });
  const human = await ctx.run({ ...options, argv: [...row.argv, '--human'] });

  expect(json.stderr).toBe(
    `${JSON.stringify({ error: { kind: 'usage', message: row.line, issues: [row.issue] } })}\n`,
  );

  expect(human.stderr).toBe(`${row.line}\n`);
});

test('it prints an issue that an extra command returns by the flag it names', async () => {
  const ctx = setupTest();
  const letter = 'n';

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    extra: {
      shelve: {
        description: 'Puts a book on a shelf.',
        args: {
          [letter]: { type: 'positional', required: false },
          note: { type: 'string', short: letter },
        },
        run: (): Promise<CommandResult> =>
          Promise.resolve({
            kind: 'usage',
            message: 'Check the note.',
            issues: [{ flag: '-n', message: 'Use a longer note.' }],
          }),
      },
    },
    client: ctx.client,
    argv: ['shelve', '--human'],
  });

  expect(run).toStrictEqual({ exitCode: 2, stdout: '', stderr: '-n: Use a longer note.\n' });
});

test.each([
  {
    typed: '--help=false',
    shown: '--help',
    argv: ['book', 'add', '--help=false', '--title', 'Dune'],
  },
  { typed: '-h=false', shown: '-h', argv: ['book', '-h=false'] },
  { typed: '-v=false', shown: '-v', argv: ['-v=false'] },
  { typed: '--version=false', shown: '--version', argv: ['--version=false'] },
])('it exits 2 and calls no procedure for $typed', async (row) => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    client: ctx.client,
    argv: row.argv,
  });

  expect(run).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr: `${JSON.stringify({
      error: {
        kind: 'usage',
        message: `${row.shown}: It takes no value. Write the flag alone.`,
        issues: [{ flag: row.shown, message: 'It takes no value. Write the flag alone.' }],
      },
    })}\n`,
  });
});

test.each([
  { rest: 'an undeclared flag', argv: ['book', 'add', '--help', '--binding', 'cloth'] },
  { rest: 'a value a number flag refuses', argv: ['book', 'lend-out', '--help', '--days', 'soon'] },
  { rest: '--input that holds no JSON', argv: ['book', 'add', '--help', '--input', 'Dune'] },
])('it prints usage on stdout and exits 0 for --help beside $rest', async (row) => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    client: ctx.client,
    argv: row.argv,
  });

  expect(run).toStrictEqual({ exitCode: 0, stdout: expect.stringContaining('USAGE:'), stderr: '' });
});

test.each([
  { output: 'a BigInt', build: () => 42n, argv: ['count'] },
  {
    output: 'a BigInt in a field, with --human',
    build: () => ({ books: 42n }),
    argv: ['count', '--human'],
  },
  { output: 'a function', build: () => () => 42, argv: ['count'] },
])('it exits 4 with a bug on stderr for an output that is $output', async (row) => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    extra: {
      count: {
        description: 'Counts the books.',
        args: {},
        run: () => Promise.resolve({ kind: 'ok', output: row.build() }),
      },
    },
    client: ctx.client,
    argv: row.argv,
  });

  expect(run).toStrictEqual({
    exitCode: 4,
    stdout: '',
    stderr: '{"error":{"kind":"bug","message":"The output of the command has no JSON form."}}\n',
  });
});

test('it exits 4 for a procedure whose output has no JSON form', async () => {
  const ctx = setupTest();
  const contract = { shelf: { count: oc.output(z.bigint()) } };
  const shelves = implement(contract);

  const handler = new RPCHandler(
    shelves.router({ shelf: { count: shelves.shelf.count.handler(() => 42n) } }),
  );

  network.use(
    http.all('https://library.test/rpc/*', async (info) => {
      const handled = await handler.handle(info.request, { prefix: '/rpc' });

      return handled.response;
    }),
  );

  const run = await ctx.run({
    name: 'library',
    contract,
    client: createORPCClient<ContractRouterClient<typeof contract>>(
      new RPCLink({ origin: 'https://library.test', url: '/rpc' }),
    ),
    argv: ['shelf', 'count'],
  });

  expect(run).toStrictEqual({
    exitCode: 4,
    stdout: '',
    stderr: '{"error":{"kind":"bug","message":"The output of the command has no JSON form."}}\n',
  });
});

test.each([
  { data: 'a BigInt in a field', build: (): unknown => ({ daysLate: 42n }) },
  {
    data: 'an object that gives a number on its own and a BigInt in its field',
    build: (): unknown => ({ toJSON: (key: string) => (key === '' ? 42 : 42n) }),
  },
])('it exits 1 with the code and the message of a refusal whose data is $data', async (row) => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    extra: {
      login: {
        description: 'Saves a library card.',
        args: {},
        run: () =>
          Promise.resolve({
            kind: 'refused',
            code: 'CARD_EXPIRED',
            message: 'Renew the card.',
            data: row.build(),
          }),
      },
    },
    client: ctx.client,
    argv: ['login'],
  });

  expect(run).toStrictEqual({
    exitCode: 1,
    stdout: '',
    stderr: '{"error":{"kind":"refused","code":"CARD_EXPIRED","message":"Renew the card."}}\n',
  });
});

test('it prints usage on stdout and exits 0 for no words when every procedure is skipped', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: { watch: libraryContract.book.watch },
    client: { watch: ctx.client.book.watch },
    argv: [],
  });

  expect(run).toStrictEqual({
    exitCode: 0,
    stdout: expect.stringContaining('USAGE:\n  library [OPTIONS]'),
    stderr: '',
  });
});

test('it prints the version on stdout and exits 0', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    client: ctx.client,
    argv: ['--version'],
  });

  expect(run).toStrictEqual({ exitCode: 0, stdout: '1.4.0\n', stderr: '' });
});

test.each([
  { argv: [], usage: 'library [COMMANDS] [OPTIONS]' },
  { argv: ['--help'], usage: 'library [COMMANDS] [OPTIONS]' },
  { argv: ['book'], usage: 'library book [COMMANDS] [OPTIONS]' },
  { argv: ['book', 'add', '-h'], usage: 'library book add [OPTIONS]' },
  { argv: ['book', 'lend-out', '--help', '--days', '3'], usage: 'library book lend-out' },
])('it prints usage on stdout and exits 0 for the words $argv', async (row) => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    overrides: { 'book.lendOut': { positionals: ['book'] } },
    client: ctx.client,
    argv: row.argv,
  });

  expect(run).toStrictEqual({
    exitCode: 0,
    stdout: expect.stringContaining(row.usage),
    stderr: '',
  });
});

test.each([
  { source: 'the MCP tool description', command: 'add', line: 'Adds a book to the catalogue.' },
  { source: 'the OpenAPI description', command: 'lend-out', line: 'Lends a book to a member.' },
  { source: 'the OpenAPI summary', command: 'remove', line: 'Removes a book.' },
])('it takes the help line of a command from $source', async (row) => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    client: ctx.client,
    argv: ['book', row.command, '--help'],
  });

  expect(run).toStrictEqual({
    exitCode: 0,
    stdout: expect.stringContaining(`${row.line}\n\nUSAGE:`),
    stderr: '',
  });
});

test('it runs an extra command that sits inside a generated group', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    extra: {
      'book watch': {
        description: 'Prints each book as it arrives.',
        args: {},
        run: () => Promise.resolve({ kind: 'ok', output: { book: 'b-1' } }),
      },
    },
    client: ctx.client,
    argv: ['book', 'watch'],
  });

  expect(run).toStrictEqual({ exitCode: 0, stdout: '{"book":"b-1"}\n', stderr: '' });
});

test.each<{
  clash: string;
  fields: string[];
  overrides: Record<string, { positionals?: string[]; flags?: Record<string, { short?: string }> }>;
  message: RegExp;
}>([
  {
    clash: 'an input field that takes a reserved flag name',
    fields: ['input'],
    overrides: {},
    message: /`search`.*`--input`, which the CLI reserves/v,
  },
  {
    clash: 'an override that makes a positional of a field with a reserved flag name',
    fields: ['input'],
    overrides: { search: { positionals: ['input'] } },
    message: /`search`.*names a positional `input`, which the CLI reserves/v,
  },
  {
    clash: 'an override that takes the short flag of --help',
    fields: ['shelf'],
    overrides: { search: { flags: { shelf: { short: 'h' } } } },
    message: /`search`.*`--shelf` the short flag `-h`, which the CLI reserves/v,
  },
  {
    clash: 'an override that takes the short flag of --version',
    fields: ['shelf'],
    overrides: { search: { flags: { shelf: { short: 'v' } } } },
    message: /`search`.*`--shelf` the short flag `-v`, which the CLI reserves/v,
  },
  {
    clash: 'two fields that share a flag name',
    fields: ['dueDate', 'due-date'],
    overrides: {},
    message: /`search`.*Two fields map to the flag name `due-date`/v,
  },
  {
    clash: 'two fields that share a short flag',
    fields: ['shelf', 'section'],
    overrides: { search: { flags: { shelf: { short: 's' }, section: { short: 's' } } } },
    message: /`search`.*Two fields take the short flag `-s`/v,
  },
  {
    clash: 'an override of a path the contract lacks',
    fields: ['shelf'],
    overrides: { 'book.burn': {} },
    message: /An override names `book\.burn`, and the contract has no such procedure/v,
  },
  {
    clash: 'an override of a field the input lacks',
    fields: ['shelf'],
    overrides: { search: { positionals: ['aisle'] } },
    message: /`search`.*The input schema has no field `aisle`/v,
  },
])('it throws at start-up for $clash', async (row) => {
  const input = z.object(Object.fromEntries(row.fields.map((field) => [field, z.string()])));

  const config: CLIConfig<AnyContractRouter> = {
    name: 'library',
    contract: { search: oc.input(input) },
    overrides: row.overrides,
  };

  const ctx = setupTest();
  const client = createORPCClient(new RPCLink({ origin: 'https://library.test', url: '/rpc' }));
  const run = ctx.run({ ...config, client, argv: ['--help'] });

  await expect(run).rejects.toThrowWithMessage(Error, row.message);
});

test('it throws at start-up for two procedures that share their words', async () => {
  const input = z.object({ book: z.string() });

  const config: CLIConfig<AnyContractRouter> = {
    name: 'library',
    contract: { book: { lendOut: oc.input(input), 'lend-out': oc.input(input) } },
  };

  const ctx = setupTest();
  const client = createORPCClient(new RPCLink({ origin: 'https://library.test', url: '/rpc' }));
  const run = ctx.run({ ...config, client, argv: ['--help'] });

  await expect(run).rejects.toThrowWithMessage(
    Error,
    /Two commands share the words `book lend-out`: the procedure `book\.lendOut` and the procedure `book\.lend-out`/v,
  );
});

test('it throws at start-up for an input with no JSON Schema form', async () => {
  const input = z.object({ shelves: z.map(z.string(), z.number()) });

  const config: CLIConfig<AnyContractRouter> = {
    name: 'library',
    contract: { search: oc.input(input) },
  };

  const ctx = setupTest();
  const client = createORPCClient(new RPCLink({ origin: 'https://library.test', url: '/rpc' }));
  const run = ctx.run({ ...config, client, argv: ['--help'] });

  await expect(run).rejects.toThrowWithMessage(
    Error,
    /The input of the procedure `search` has no JSON Schema form: Map cannot be/v,
  );
});

test.each([
  {
    clash: 'takes the words of a procedure',
    words: 'book lend-out',
    message:
      /Two commands share the words `book lend-out`: the procedure `book\.lendOut` and the extra command `book lend-out`/v,
  },
  {
    clash: "takes a group's word on its own",
    words: 'book',
    message: /The word `book` is both a command and a group: the extra command `book`/v,
  },
  {
    clash: 'has no words',
    words: ' ',
    message: /An extra command has no words/v,
  },
])('it throws at start-up for an extra command that $clash', async (row) => {
  const config: CLIConfig<typeof libraryContract> = {
    name: 'library',
    contract: libraryContract,
    extra: {
      [row.words]: {
        description: 'Lends a book.',
        args: {},
        run: () => Promise.resolve({ kind: 'ok', output: null }),
      },
    },
  };

  const ctx = setupTest();
  const run = ctx.run({ ...config, client: ctx.client, argv: ['--help'] });

  await expect(run).rejects.toThrowWithMessage(Error, row.message);
});

test.each<{ clash: string; args: Record<string, ArgSchema>; message: RegExp }>([
  {
    clash: 'takes a reserved flag name',
    args: { human: { type: 'boolean' } },
    message: /The extra command `login` takes the flag `--human`, which the CLI reserves/v,
  },
  {
    clash: 'names a positional as a reserved flag',
    args: { human: { type: 'positional' } },
    message: /The extra command `login` names a positional `human`, which the CLI reserves/v,
  },
  {
    clash: 'gives a flag the short flag of --help',
    args: { hall: { type: 'string', short: 'h' } },
    message:
      /The extra command `login` gives `--hall` the short flag `-h`, which the CLI reserves/v,
  },
  {
    clash: 'gives a flag the short flag of --version',
    args: { vault: { type: 'string', short: 'v' } },
    message:
      /The extra command `login` gives `--vault` the short flag `-v`, which the CLI reserves/v,
  },
  {
    clash: 'gives two flags one short flag',
    args: { name: { type: 'string', short: 'n' }, nickname: { type: 'string', short: 'n' } },
    message: /The extra command `login` gives `--name` and `--nickname` the short flag `-n`/v,
  },
  {
    clash: 'takes the negated form of its boolean flag as a flag',
    args: { force: { type: 'boolean' }, 'no-force': { type: 'boolean' } },
    message: /The extra command `login` takes the flag `--no-force`, which turns `--force` off/v,
  },
  {
    clash: 'takes the negated form of a reserved flag as a flag',
    args: { 'no-human': { type: 'boolean' } },
    message:
      /The extra command `login` takes the flag `--no-human`, the `no-` form of `--human`, which the CLI reserves/v,
  },
  {
    clash: 'takes the negated form of a reserved flag that is no boolean as a flag',
    args: { 'no-input': { type: 'string' } },
    message:
      /The extra command `login` takes the flag `--no-input`, the `no-` form of `--input`, which the CLI reserves/v,
  },
  {
    clash: 'names two flags that are one in kebab case',
    args: { dryRun: { type: 'boolean', toKebab: true }, 'dry-run': { type: 'boolean' } },
    message: /The extra command `login` takes the flag `--dry-run` twice/v,
  },
  {
    clash: 'names a flag in camel case that gunshi takes as written',
    args: { dryRun: { type: 'boolean' } },
    message: /The extra command `login` names the flag `dryRun`: name it `dry-run`/v,
  },
])('it throws at start-up for an extra command that $clash', async (row) => {
  const config: CLIConfig<typeof libraryContract> = {
    name: 'library',
    contract: libraryContract,
    extra: {
      login: {
        description: 'Saves a library card.',
        args: row.args,
        run: () => Promise.resolve({ kind: 'ok', output: null }),
      },
    },
  };

  const ctx = setupTest();
  const run = ctx.run({ ...config, client: ctx.client, argv: ['--help'] });

  await expect(run).rejects.toThrowWithMessage(Error, row.message);
});

test('it throws at start-up for an input field that takes the negated form of a reserved flag', async () => {
  const config: CLIConfig<AnyContractRouter> = {
    name: 'library',
    contract: { search: oc.input(z.object({ noHuman: z.string() })) },
  };

  const ctx = setupTest();
  const client = createORPCClient(new RPCLink({ origin: 'https://library.test', url: '/rpc' }));
  const run = ctx.run({ ...config, client, argv: ['--help'] });

  await expect(run).rejects.toThrowWithMessage(
    Error,
    /`search`.*takes the flag `--no-human`, the `no-` form of `--human`, which the CLI reserves/v,
  );
});

test('it throws at start-up for an override of a procedure whose output is an event iterator', async () => {
  const config: CLIConfig<typeof libraryContract> = {
    name: 'library',
    contract: libraryContract,
    overrides: { 'book.watch': {} },
  };

  const ctx = setupTest();
  const run = ctx.run({ ...config, client: ctx.client, argv: ['--help'] });

  await expect(run).rejects.toThrowWithMessage(
    Error,
    /An override names `book\.watch`, which gets no command/v,
  );
});

test('it runs a procedure under the words of the command of its override', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    overrides: { 'book.lendOut': { command: ['loans', 'new'], positionals: ['book'] } },
    client: ctx.client,
    argv: ['loans', 'new', 'b-7', '--member', 'm-2'],
  });

  expect(run).toStrictEqual({
    exitCode: 0,
    stdout: '{"book":"b-7","member":"m-2","days":14}\n',
    stderr: '',
  });
});

test('it exits 2 for the router-path words of a procedure whose override gives a command', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    overrides: { 'book.lendOut': { command: ['loans', 'new'] } },
    client: ctx.client,
    argv: ['book', 'lend-out', '--book', 'b-7', '--member', 'm-2'],
  });

  expect(run).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr:
      '{"error":{"kind":"usage","message":"Command not found: lend-out. Unknown option: --book. Unknown option: --member."}}\n',
  });
});

test('it runs a procedure under a command of one word that sits in no group', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    overrides: { 'shelf.list': { command: ['shelves'] } },
    client: ctx.client,
    argv: ['shelves'],
  });

  expect(run).toStrictEqual({ exitCode: 0, stdout: '["fiction","maps"]\n', stderr: '' });
});

test.each([
  { argv: ['--help'], usage: 'COMMANDS:\n  book\n  loans\n  member\n  shelf\n\n' },
  {
    argv: ['loans'],
    usage:
      'USAGE:\n  library loans [COMMANDS] [OPTIONS]\n\nCOMMANDS:\n  new [OPTIONS]          Lends a book to a member.\n\n',
  },
  {
    argv: ['book'],
    usage:
      'COMMANDS:\n  add [OPTIONS]             Adds a book to the catalogue.\n  remove [OPTIONS]          Removes a book.\n\n',
  },
  { argv: ['loans', 'new', '--help'], usage: 'USAGE:\n  library loans new [OPTIONS]\n' },
])(
  'it shows the words of the command of an override, and never the router-path words, in the usage for the words $argv',
  async (row) => {
    const ctx = setupTest();

    const run = await ctx.run({
      name: 'library',
      contract: libraryContract,
      overrides: { 'book.lendOut': { command: ['loans', 'new'] } },
      client: ctx.client,
      argv: row.argv,
    });

    expect(run).toStrictEqual({
      exitCode: 0,
      stdout: expect.stringContaining(row.usage),
      stderr: '',
    });
  },
);

test.each([
  {
    fault: 'no word',
    command: [],
    message: /The procedure `book\.lendOut` gives no command: its `command` holds no word/v,
  },
  {
    fault: 'an empty word',
    command: ['loans', ''],
    message: /`book\.lendOut`.*its `command` holds the word ``, which is not kebab case/v,
  },
  {
    fault: 'a word with a capital',
    command: ['loans', 'newLoan'],
    message: /`book\.lendOut`.*its `command` holds the word `newLoan`, which is not kebab case/v,
  },
  {
    fault: 'a word that starts with a digit',
    command: ['2nd-loan'],
    message: /`book\.lendOut`.*its `command` holds the word `2nd-loan`, which is not kebab case/v,
  },
  {
    fault: 'a word that starts with a hyphen',
    command: ['-loan'],
    message: /`book\.lendOut`.*its `command` holds the word `-loan`, which is not kebab case/v,
  },
  {
    fault: 'a word with two hyphens in a row',
    command: ['new--loan'],
    message: /`book\.lendOut`.*its `command` holds the word `new--loan`, which is not kebab case/v,
  },
  {
    fault: 'a word that ends with a hyphen',
    command: ['loan-'],
    message: /`book\.lendOut`.*its `command` holds the word `loan-`, which is not kebab case/v,
  },
  {
    fault: 'two words in one element',
    command: ['loans new'],
    message: /`book\.lendOut`.*its `command` holds the word `loans new`, which is not kebab case/v,
  },
])('it throws at start-up for a command of an override with $fault', async (row) => {
  const ctx = setupTest();

  const run = ctx.run({
    name: 'library',
    contract: libraryContract,
    overrides: { 'book.lendOut': { command: row.command } },
    client: ctx.client,
    argv: ['--help'],
  });

  await expect(run).rejects.toThrowWithMessage(Error, row.message);
});

test.each([
  {
    clash: 'the words of another procedure',
    command: ['book', 'remove'],
    message:
      /Two commands share the words `book remove`: the procedure `book\.lendOut` and the procedure `book\.remove`/v,
  },
  {
    clash: 'the words of an extra command',
    command: ['login'],
    message:
      /Two commands share the words `login`: the procedure `book\.lendOut` and the extra command `login`/v,
  },
  {
    clash: "a group's word on its own",
    command: ['shelf'],
    message:
      /The word `shelf` is both a command and a group: the procedure `book\.lendOut` takes it on its own, and the procedure `shelf\.count` sits inside it/v,
  },
  {
    clash: 'words inside the words of another procedure',
    command: ['book', 'remove', 'all'],
    message:
      /The word `book remove` is both a command and a group: the procedure `book\.remove` takes it on its own, and the procedure `book\.lendOut` sits inside it/v,
  },
])('it throws at start-up for a command of an override that takes $clash', async (row) => {
  const ctx = setupTest();

  const run = ctx.run({
    name: 'library',
    contract: libraryContract,
    overrides: { 'book.lendOut': { command: row.command } },
    extra: {
      login: {
        description: 'Saves a library card.',
        args: {},
        run: () => Promise.resolve({ kind: 'ok', output: null }),
      },
    },
    client: ctx.client,
    argv: ['--help'],
  });

  await expect(run).rejects.toThrowWithMessage(Error, row.message);
});

test('it throws at start-up for two overrides whose commands share their words', async () => {
  const ctx = setupTest();

  const run = ctx.run({
    name: 'library',
    contract: libraryContract,
    overrides: {
      'book.lendOut': { command: ['loans', 'new'] },
      'member.join': { command: ['loans', 'new'] },
    },
    client: ctx.client,
    argv: ['--help'],
  });

  await expect(run).rejects.toThrowWithMessage(
    Error,
    /Two commands share the words `loans new`: the procedure `book\.lendOut` and the procedure `member\.join`/v,
  );
});

test('it exits 2 and calls no procedure for the words of a hidden procedure', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    overrides: { 'book.remove': { hidden: true } },
    client: ctx.client,
    argv: ['book', 'remove', '--book', 'b-7'],
  });

  expect(run).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr:
      '{"error":{"kind":"usage","message":"Command not found: remove. Unknown option: --book."}}\n',
  });
});

test.each([
  { argv: [], usage: 'COMMANDS:\n  book\n  shelf\n\n' },
  {
    argv: ['book'],
    usage:
      'COMMANDS:\n  add [OPTIONS]               Adds a book to the catalogue.\n  lend-out [OPTIONS]          Lends a book to a member.\n\n',
  },
])('it lists no hidden procedure in the usage for the words $argv', async (row) => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    overrides: { 'book.remove': { hidden: true }, 'member.join': { hidden: true } },
    client: ctx.client,
    argv: row.argv,
  });

  expect(run).toStrictEqual({
    exitCode: 0,
    stdout: expect.stringContaining(row.usage),
    stderr: '',
  });
});

test('it runs an extra command that takes the words of a hidden procedure', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    overrides: { 'book.remove': { hidden: true } },
    extra: {
      'book remove': {
        description: 'Removes a book after asking the shelf.',
        args: { book: { type: 'positional' } },
        run: (context) =>
          Promise.resolve({ kind: 'ok', output: { removed: context.values['book'] } }),
      },
    },
    client: ctx.client,
    argv: ['book', 'remove', 'b-7'],
  });

  expect(run).toStrictEqual({ exitCode: 0, stdout: '{"removed":"b-7"}\n', stderr: '' });
});

test('it runs the other commands beside a hidden procedure whose output is an event iterator', async () => {
  const ctx = setupTest();

  const run = await ctx.run({
    name: 'library',
    contract: libraryContract,
    overrides: { 'book.watch': { hidden: true } },
    client: ctx.client,
    argv: ['shelf', 'list'],
  });

  expect(run).toStrictEqual({ exitCode: 0, stdout: '["fiction","maps"]\n', stderr: '' });
});
