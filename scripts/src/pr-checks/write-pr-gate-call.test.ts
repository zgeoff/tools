import { expect, test } from 'bun:test';
import { writePrGateCall } from './write-pr-gate-call.ts';

function setupTest() {
  const outputs: string[] = [];

  const run = async (prYml: string | null) => {
    const exitCode = await writePrGateCall({
      env: { GITHUB_OUTPUT: '/o' },
      readText: (path) =>
        path === '.github/workflows/pr.yml' && prYml !== null
          ? Promise.resolve(prYml)
          : Promise.reject(new Error('ENOENT')),
      appendOutput: (_path, text) => {
        outputs.push(text);

        return Promise.resolve();
      },
    });

    return { exitCode, output: outputs.join('') };
  };

  return { run };
}

test('it reports a call when a job of pr.yml uses pr-gate.yml', async () => {
  const ctx = setupTest();

  const result = await ctx.run(
    'jobs:\n  pr:\n    uses: zgeoff/tools/.github/workflows/pr-gate.yml@0123456789abcdef # main\n',
  );

  expect(result).toStrictEqual({ exitCode: 0, output: 'called=true\n' });
});

test('it reports no call when pr.yml only mentions pr-gate.yml in a comment', async () => {
  const ctx = setupTest();

  const result = await ctx.run(
    '# Will move to pr-gate.yml later\njobs:\n  pr:\n    uses: zgeoff/tools/.github/workflows/bun-checks.yml@main\n',
  );

  expect(result).toStrictEqual({ exitCode: 0, output: 'called=false\n' });
});

test('it reports no call when a step only names pr-gate.yml in a string', async () => {
  const ctx = setupTest();

  const result = await ctx.run(
    'jobs:\n  lint:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo pr-gate.yml\n',
  );

  expect(result).toStrictEqual({ exitCode: 0, output: 'called=false\n' });
});

test('it reports no call when pr.yml is missing', async () => {
  const ctx = setupTest();

  const result = await ctx.run(null);

  expect(result).toStrictEqual({ exitCode: 0, output: 'called=false\n' });
});

test('it reports no call when pr.yml is not valid YAML', async () => {
  const ctx = setupTest();

  const result = await ctx.run('jobs: [unclosed\n');

  expect(result).toStrictEqual({ exitCode: 0, output: 'called=false\n' });
});
