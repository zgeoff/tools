import { expect, test } from 'bun:test';
import { formatResult } from './format-result.ts';

test('it formats an output as one line of JSON on stdout', () => {
  const formatted = formatResult({ kind: 'ok', output: { book: 'b-7' } }, false, []);

  expect(formatted).toStrictEqual({ exitCode: 0, stdout: '{"book":"b-7"}\n', stderr: '' });
});

test.each([
  { output: 'a BigInt', build: (): unknown => 42n, human: false },
  { output: 'a BigInt in a field', build: (): unknown => ({ books: 42n }), human: false },
  {
    output: 'a BigInt in a field, as readable text',
    build: (): unknown => ({ books: 42n }),
    human: true,
  },
  { output: 'a function', build: (): unknown => () => 42, human: false },
  { output: 'a function, as readable text', build: (): unknown => () => 42, human: true },
  {
    output: 'a value that holds itself',
    build: (): unknown => {
      const shelf: Record<string, unknown> = { name: 'fiction' };

      shelf['inside'] = shelf;

      return shelf;
    },
    human: false,
  },
])('it formats a bug for an output that is $output', (row) => {
  const formatted = formatResult({ kind: 'ok', output: row.build() }, row.human, []);

  expect(formatted).toStrictEqual({
    exitCode: 4,
    stdout: '',
    stderr: '{"error":{"kind":"bug","message":"The output of the command has no JSON form."}}\n',
  });
});

test('it prints the human text of a result whose output has no JSON form', () => {
  const formatted = formatResult({ kind: 'ok', output: 42n, human: 'Counted 42 books.' }, true, []);

  expect(formatted).toStrictEqual({ exitCode: 0, stdout: 'Counted 42 books.\n', stderr: '' });
});

test('it leaves out the data of a refusal when the data has no JSON form', () => {
  const formatted = formatResult(
    { kind: 'refused', code: 'CARD_EXPIRED', message: 'Renew the card.', data: { daysLate: 42n } },
    false,
    [],
  );

  expect(formatted).toStrictEqual({
    exitCode: 1,
    stdout: '',
    stderr: '{"error":{"kind":"refused","code":"CARD_EXPIRED","message":"Renew the card."}}\n',
  });
});

test('it leaves out the data of a refusal whose data has a JSON form on its own and none in its field', () => {
  const formatted = formatResult(
    {
      kind: 'refused',
      code: 'CARD_EXPIRED',
      message: 'Renew the card.',
      data: { toJSON: (key: string) => (key === '' ? 42 : 42n) },
    },
    false,
    [],
  );

  expect(formatted).toStrictEqual({
    exitCode: 1,
    stdout: '',
    stderr: '{"error":{"kind":"refused","code":"CARD_EXPIRED","message":"Renew the card."}}\n',
  });
});

test('it leaves out the data of a refusal when the data is a function', () => {
  const formatted = formatResult(
    { kind: 'refused', code: 'CARD_EXPIRED', message: 'Renew the card.', data: () => 42 },
    false,
    [],
  );

  expect(formatted).toStrictEqual({
    exitCode: 1,
    stdout: '',
    stderr: '{"error":{"kind":"refused","code":"CARD_EXPIRED","message":"Renew the card."}}\n',
  });
});

test('it formats a usage result with its issues as one line of JSON on stderr', () => {
  const formatted = formatResult(
    {
      kind: 'usage',
      message: 'Invalid input.',
      issues: [{ flag: 'address', path: ['town'], message: 'Required' }],
    },
    false,
    [],
  );

  expect(formatted).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr:
      '{"error":{"kind":"usage","message":"Invalid input.","issues":[{"flag":"address","path":["town"],"message":"Required"}]}}\n',
  });
});

test('it formats a usage result as a line per issue on stderr for readable text', () => {
  const formatted = formatResult(
    {
      kind: 'usage',
      message: 'Invalid input.',
      issues: [
        { flag: 'reason', message: 'Required' },
        { flag: 'address', path: ['town'], message: 'Required' },
      ],
    },
    true,
    [],
  );

  expect(formatted).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr: '--reason: Required\n--address at town: Required\n',
  });
});

test.each([
  { name: 'a next-line character', end: '\u0085', escape: String.raw`\u0085` },
  { name: 'a line separator', end: '\u2028', escape: String.raw`\u2028` },
  { name: 'a paragraph separator', end: '\u2029', escape: String.raw`\u2029` },
])('it escapes $name in the JSON of an output, so the output is one line', (row) => {
  const formatted = formatResult(
    { kind: 'ok', output: { note: `Mint.${row.end}Signed.` } },
    false,
    [],
  );

  expect(formatted).toStrictEqual({
    exitCode: 0,
    stdout: `{"note":"Mint.${row.escape}Signed."}\n`,
    stderr: '',
  });
});

test.each([
  { name: 'a next-line character', end: '\u0085', escape: String.raw`\u0085` },
  { name: 'a line separator', end: '\u2028', escape: String.raw`\u2028` },
  { name: 'a paragraph separator', end: '\u2029', escape: String.raw`\u2029` },
])('it escapes $name in the JSON of an issue, so the error is one line', (row) => {
  const formatted = formatResult(
    {
      kind: 'usage',
      message: 'Invalid input.',
      issues: [{ flag: 'note', message: `Too long.${row.end}Cut it.` }],
    },
    false,
    [],
  );

  expect(formatted).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr: `{"error":{"kind":"usage","message":"Invalid input.","issues":[{"flag":"note","message":"Too long.${row.escape}Cut it."}]}}\n`,
  });
});
