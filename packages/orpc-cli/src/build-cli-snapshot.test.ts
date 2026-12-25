import { expect, test } from 'bun:test';
import { oc } from '@orpc/contract';
import type { AnyContractRouter } from '@orpc/contract';
import type { ArgSchema } from 'gunshi';
import { z } from 'zod';
import { buildCLISnapshot } from './build-cli-snapshot.ts';
import { libraryContract } from './test-utils/library-contract.ts';
import type { CLIConfig } from './types.ts';

test('it holds the usage line, the procedure path, the flags and the output schema of each generated command, the usage line of each extra command and the skipped procedures', () => {
  const snapshot = buildCLISnapshot({
    name: 'library',
    contract: {
      book: {
        lendOut: libraryContract.book.lendOut,
        remove: libraryContract.book.remove,
        watch: libraryContract.book.watch,
      },
    },
    overrides: {
      'book.lendOut': {
        positionals: ['book'],
        flags: { days: { short: 'd' }, note: { fromFile: true } },
        human: (output) => `Lent ${output.book}.`,
      },
    },
    extra: {
      login: {
        description: 'Saves a library card.',
        args: { card: { type: 'positional' }, force: { type: 'boolean' } },
        run: () => Promise.resolve({ kind: 'ok', output: null }),
      },
    },
  });

  expect(snapshot).toBe(`{
  "commands": {
    "book lend-out": {
      "flags": [
        {
          "field": "book",
          "flag": "book",
          "fromFile": false,
          "positional": true,
          "repeated": false,
          "required": true,
          "type": "string"
        },
        {
          "field": "member",
          "flag": "member",
          "fromFile": false,
          "positional": false,
          "repeated": false,
          "required": true,
          "type": "string"
        },
        {
          "field": "days",
          "flag": "days",
          "fromFile": false,
          "positional": false,
          "repeated": false,
          "required": false,
          "short": "d",
          "type": "integer"
        },
        {
          "field": "note",
          "flag": "note",
          "fromFile": true,
          "positional": false,
          "repeated": false,
          "required": false,
          "type": "string"
        }
      ],
      "output": {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "additionalProperties": false,
        "properties": {
          "book": {
            "type": "string"
          },
          "days": {
            "maximum": 9007199254740991,
            "minimum": -9007199254740991,
            "type": "integer"
          },
          "member": {
            "type": "string"
          },
          "note": {
            "type": "string"
          }
        },
        "required": [
          "book",
          "member",
          "days"
        ],
        "type": "object"
      },
      "path": "book.lendOut",
      "usage": "library book lend-out <book> --member <string> [--days <integer>] [--note <string> | --note-file <path>]"
    },
    "book remove": {
      "flags": [
        {
          "field": "book",
          "flag": "book",
          "fromFile": false,
          "positional": false,
          "repeated": false,
          "required": true,
          "type": "string"
        }
      ],
      "output": null,
      "path": "book.remove",
      "usage": "library book remove --book <string>"
    },
    "login": {
      "usage": "library login <card> [--force]"
    }
  },
  "skipped": [
    {
      "path": "book.watch",
      "reason": "event-iterator"
    }
  ]
}
`);
});

test('it lists the positionals of a usage line in the order of the override', () => {
  const snapshot = buildCLISnapshot({
    name: 'library',
    contract: { book: { lendOut: libraryContract.book.lendOut } },
    overrides: { 'book.lendOut': { positionals: ['member', 'book'] } },
  });

  expect(snapshot).toInclude(
    '"usage": "library book lend-out <member> <book> [--days <integer>] [--note <string>]"',
  );
});

test('it holds no command for a contract whose every procedure is skipped', () => {
  const snapshot = buildCLISnapshot({
    name: 'library',
    contract: { watch: libraryContract.book.watch },
  });

  expect(snapshot).toBe(`{
  "commands": {},
  "skipped": [
    {
      "path": "watch",
      "reason": "event-iterator"
    }
  ]
}
`);
});

test('it keeps apart the definitions that two output schemas of a procedure share a name for', () => {
  const textCode = z.string().meta({ id: 'code' });
  const numberCode = z.number().meta({ id: 'code' });

  const snapshot = buildCLISnapshot({
    name: 'library',
    contract: {
      search: oc.output(z.object({ one: textCode })).output(z.object({ two: numberCode })),
    },
  });

  expect(snapshot).toInclude(`"$defs": {
          "schema-1-code": {
            "type": "string"
          },
          "schema-2-code": {
            "type": "number"
          }
        },`);
});

test("it keeps a field's description from the contract in its flag", () => {
  const snapshot = buildCLISnapshot({
    name: 'library',
    contract: { book: { add: libraryContract.book.add } },
  });

  expect(snapshot).toInclude(`{
          "description": "The title on the cover.",
          "field": "title",
          "flag": "title",`);
});

test('it gives the same snapshot for two builds of one config', () => {
  const first = buildCLISnapshot({
    name: 'library',
    contract: libraryContract,
    overrides: { 'book.lendOut': { positionals: ['book', 'member'] } },
  });

  const second = buildCLISnapshot({
    name: 'library',
    contract: libraryContract,
    overrides: { 'book.lendOut': { positionals: ['book', 'member'] } },
  });

  expect(second).toBe(first);
});

test('it sorts the commands by their words, whatever the order of the contract', () => {
  const snapshot = buildCLISnapshot({
    name: 'library',
    contract: {
      shelf: { list: libraryContract.shelf.list },
      book: { remove: libraryContract.book.remove },
    },
    extra: {
      login: {
        description: 'Saves a library card.',
        args: {},
        run: () => Promise.resolve({ kind: 'ok', output: null }),
      },
    },
  });

  expect(snapshot.match(/^ {4}"[^"]+": \{$/gmv)).toStrictEqual([
    '    "book remove": {',
    '    "login": {',
    '    "shelf list": {',
  ]);
});

test('it marks the output of a transform, whose type nothing states', () => {
  const size = z.string().transform((text) => text.length);

  const snapshot: unknown = JSON.parse(
    buildCLISnapshot({ name: 'library', contract: { measure: oc.output(size) } }),
  );

  expect(snapshot).toMatchObject({
    commands: { measure: { output: { 'x-unrepresentable': 'transform' } } },
  });
});

test('it throws for a date in a union, naming the procedure', () => {
  const until = z.union([z.date(), z.number()]);
  const contract = { hold: oc.input(z.object({ until })) };

  expect(() => buildCLISnapshot({ name: 'library', contract })).toThrowWithMessage(
    Error,
    /`hold`.*takes a date inside a union/v,
  );
});

test('it throws for an output with no JSON Schema form', () => {
  const output = z.object({ shelves: z.map(z.string(), z.number()) });

  const config: CLIConfig<AnyContractRouter> = {
    name: 'library',
    contract: { search: oc.output(output) },
  };

  expect(() => buildCLISnapshot(config)).toThrowWithMessage(
    Error,
    /The output of the procedure `search` has no JSON Schema form: Map cannot be/v,
  );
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
])('it throws for $clash', (row) => {
  const input = z.object(Object.fromEntries(row.fields.map((field) => [field, z.string()])));

  const config: CLIConfig<AnyContractRouter> = {
    name: 'library',
    contract: { search: oc.input(input) },
    overrides: row.overrides,
  };

  expect(() => buildCLISnapshot(config)).toThrowWithMessage(Error, row.message);
});

test('it throws for two procedures that share their words', () => {
  const input = z.object({ book: z.string() });

  const config: CLIConfig<AnyContractRouter> = {
    name: 'library',
    contract: { book: { lendOut: oc.input(input), 'lend-out': oc.input(input) } },
  };

  expect(() => buildCLISnapshot(config)).toThrowWithMessage(
    Error,
    /Two commands share the words `book lend-out`: the procedure `book\.lendOut` and the procedure `book\.lend-out`/v,
  );
});

test('it throws for an input with no JSON Schema form', () => {
  const input = z.object({ shelves: z.map(z.string(), z.number()) });

  const config: CLIConfig<AnyContractRouter> = {
    name: 'library',
    contract: { search: oc.input(input) },
  };

  expect(() => buildCLISnapshot(config)).toThrowWithMessage(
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
])('it throws for an extra command that $clash', (row) => {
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

  expect(() => buildCLISnapshot(config)).toThrowWithMessage(Error, row.message);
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
])('it throws for an extra command that $clash', (row) => {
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

  expect(() => buildCLISnapshot(config)).toThrowWithMessage(Error, row.message);
});

test('it throws for an input field that takes the negated form of a reserved flag', () => {
  const config: CLIConfig<AnyContractRouter> = {
    name: 'library',
    contract: { search: oc.input(z.object({ noHuman: z.string() })) },
  };

  expect(() => buildCLISnapshot(config)).toThrowWithMessage(
    Error,
    /`search`.*takes the flag `--no-human`, the `no-` form of `--human`, which the CLI reserves/v,
  );
});

test('it holds the path of each procedure on its command, whether an override names the command or the router path does, and none on an extra command', () => {
  const snapshot = buildCLISnapshot({
    name: 'library',
    contract: {
      book: { lendOut: libraryContract.book.lendOut, remove: libraryContract.book.remove },
      shelf: { list: libraryContract.shelf.list },
    },
    overrides: { 'book.lendOut': { command: ['loans', 'new'] } },
    extra: {
      login: {
        description: 'Saves a library card.',
        args: {},
        run: () => Promise.resolve({ kind: 'ok', output: null }),
      },
    },
  });

  expect(snapshot.match(/^ {4}"[^"]+": \{$|^ {6}"(?:path|usage)": .*$/gmv)).toStrictEqual([
    '    "book remove": {',
    '      "path": "book.remove",',
    '      "usage": "library book remove --book <string>"',
    '    "loans new": {',
    '      "path": "book.lendOut",',
    '      "usage": "library loans new --book <string> --member <string> [--days <integer>] [--note <string>]"',
    '    "login": {',
    '      "usage": "library login"',
    '    "shelf list": {',
    '      "path": "shelf.list",',
    '      "usage": "library shelf list"',
  ]);
});

test('it lists a hidden procedure under skipped, sorted by path beside the event iterators, and holds no command for it', () => {
  const snapshot = buildCLISnapshot({
    name: 'library',
    contract: {
      shelf: { list: libraryContract.shelf.list },
      book: { watch: libraryContract.book.watch, remove: libraryContract.book.remove },
    },
    overrides: { 'shelf.list': { hidden: true }, 'book.remove': { hidden: true } },
  });

  expect(snapshot).toBe(`{
  "commands": {},
  "skipped": [
    {
      "path": "book.remove",
      "reason": "hidden"
    },
    {
      "path": "book.watch",
      "reason": "event-iterator"
    },
    {
      "path": "shelf.list",
      "reason": "hidden"
    }
  ]
}
`);
});

test('it lists a hidden procedure whose output is an event iterator once, as hidden', () => {
  const snapshot = buildCLISnapshot({
    name: 'library',
    contract: { book: { watch: libraryContract.book.watch } },
    overrides: { 'book.watch': { hidden: true } },
  });

  expect(snapshot).toBe(`{
  "commands": {},
  "skipped": [
    {
      "path": "book.watch",
      "reason": "hidden"
    }
  ]
}
`);
});

test('it names a command, its positional and its flag with each acronym as one word', () => {
  const input = z.object({ bookID: z.string(), memberID: z.string() });
  const getURL = oc.input(input).output(z.string());

  const snapshot = buildCLISnapshot({
    name: 'library',
    contract: { book: { getURL } },
    overrides: { 'book.getURL': { positionals: ['bookID'] } },
  });

  expect(snapshot).toInclude('"usage": "library book get-url <book-id> --member-id <string>"');
});

test('it holds an extra command under the words of a hidden procedure', () => {
  const snapshot = buildCLISnapshot({
    name: 'library',
    contract: { book: { remove: libraryContract.book.remove } },
    overrides: { 'book.remove': { hidden: true } },
    extra: {
      'book remove': {
        description: 'Removes a book after asking the shelf.',
        args: { book: { type: 'positional' } },
        run: () => Promise.resolve({ kind: 'ok', output: null }),
      },
    },
  });

  expect(snapshot).toBe(`{
  "commands": {
    "book remove": {
      "usage": "library book remove <book>"
    }
  },
  "skipped": [
    {
      "path": "book.remove",
      "reason": "hidden"
    }
  ]
}
`);
});

test.each([
  {
    fault: 'no word',
    command: [],
    message: /The procedure `book\.lendOut` gives no command: its `command` holds no word/v,
  },
  {
    fault: 'a word that is not kebab case',
    command: ['loans', 'newLoan'],
    message: /`book\.lendOut`.*its `command` holds the word `newLoan`, which is not kebab case/v,
  },
  {
    fault: 'the words of another procedure',
    command: ['book', 'remove'],
    message:
      /Two commands share the words `book remove`: the procedure `book\.lendOut` and the procedure `book\.remove`/v,
  },
])('it throws for a command of an override with $fault', (row) => {
  const config: CLIConfig<typeof libraryContract> = {
    name: 'library',
    contract: libraryContract,
    overrides: { 'book.lendOut': { command: row.command } },
  };

  expect(() => buildCLISnapshot(config)).toThrowWithMessage(Error, row.message);
});

test('it throws for an override of a procedure whose output is an event iterator', () => {
  const config: CLIConfig<typeof libraryContract> = {
    name: 'library',
    contract: libraryContract,
    overrides: { 'book.watch': {} },
  };

  expect(() => buildCLISnapshot(config)).toThrowWithMessage(
    Error,
    /An override names `book\.watch`, which gets no command/v,
  );
});
