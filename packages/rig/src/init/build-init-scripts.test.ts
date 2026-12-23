import { expect, test } from 'bun:test';
import { defineRig } from '../config/define-rig.ts';
import { buildInitScripts } from './build-init-scripts.ts';

test('it adds the test and related scripts and keeps the scripts it does not own', () => {
  const scripts = buildInitScripts({ lint: 'oxlint' }, defineRig({}), [], false);

  expect(scripts).toStrictEqual({
    lint: 'oxlint',
    test: 'rig unit',
    'test:related': 'rig related',
  });
});

test('it keeps a test script that the repo already defines', () => {
  const scripts = buildInitScripts({ test: 'bun test' }, defineRig({}), [], false);

  expect(scripts['test']).toBe('bun test');
});

test('it adds a script for a built-in lane that has a tracked test file', () => {
  const files = ['src/view.browser.test.tsx', 'src/clock.host.test.ts', 'src/a.test.ts'];
  const scripts = buildInitScripts({}, defineRig({}), files, false);

  expect(Object.keys(scripts)).toStrictEqual(['test', 'test:related', 'test:browser', 'test:host']);
  expect(scripts['test:browser']).toBe('rig browser');
  expect(scripts['test:host']).toBe('rig host');
});

test('it adds the e2e script when git tracks an e2e folder', () => {
  const scripts = buildInitScripts({}, defineRig({}), ['e2e/login.test.ts'], false);

  expect(scripts['test:e2e']).toBe('rig e2e');
});

test('it adds no e2e script for a root e2e folder in a workspace repo', () => {
  const scripts = buildInitScripts({}, defineRig({}), ['e2e/login.test.ts'], true);

  expect(scripts['test:e2e']).toBeUndefined();
});

test('it adds no script for a built-in lane when the config ignores every one of its test files', () => {
  const config = defineRig({ ignore: ['docs/drafts/**'] });
  const files = ['docs/drafts/glaze.docker.test.ts', 'docs/drafts/e2e/fire.test.ts'];
  const scripts = buildInitScripts({}, config, files, false);

  expect(Object.keys(scripts)).toStrictEqual(['test', 'test:related']);
});

test('it adds no e2e script for an e2e folder that holds no test file', () => {
  const scripts = buildInitScripts({}, defineRig({}), ['e2e/README.md'], false);

  expect(scripts['test:e2e']).toBeUndefined();
});

test('it adds a script for a lane the config declares, even with no test file yet', () => {
  const config = defineRig({ lanes: { kiln: { limit: '15s' } } });
  const scripts = buildInitScripts({}, config, [], false);

  expect(scripts['test:kiln']).toBe('rig kiln');
});

test('it keeps a lane script that the repo already defines', () => {
  const config = defineRig({ lanes: { 'alert-rules': { limit: '15s' } } });

  const scripts = buildInitScripts(
    { 'test:alert-rules': 'bash scripts/run-shell-suites.sh alert-rules' },
    config,
    [],
    false,
  );

  expect(scripts['test:alert-rules']).toBe('bash scripts/run-shell-suites.sh alert-rules');
});

test('it adds a missing lane script beside a lane script the repo already defines', () => {
  const config = defineRig({ lanes: { kiln: { limit: '15s' } } });

  const scripts = buildInitScripts(
    { 'test:host': 'bun test .host.test.ts' },
    config,
    ['src/clock.host.test.ts'],
    false,
  );

  expect(scripts).toStrictEqual({
    'test:host': 'bun test .host.test.ts',
    test: 'rig unit',
    'test:related': 'rig related',
    'test:kiln': 'rig kiln',
  });
});

test('it keeps the related, bench and eval scripts that the repo already defines', () => {
  const scripts = buildInitScripts(
    {
      'test:related': 'bun scripts/run-related-tests.ts',
      bench: 'bun bench/run.ts',
      eval: 'bun evals/run.ts',
    },
    defineRig({}),
    ['bench/boil.bench.ts', 'evals/taste/run-taste-eval.ts'],
    false,
  );

  expect(scripts).toStrictEqual({
    'test:related': 'bun scripts/run-related-tests.ts',
    bench: 'bun bench/run.ts',
    eval: 'bun evals/run.ts',
    test: 'rig unit',
  });
});

test('it adds the bench and eval scripts when git tracks benchmarks and evaluations', () => {
  const scripts = buildInitScripts(
    {},
    defineRig({}),
    ['bench/boil.bench.ts', 'evals/taste/run-taste-eval.ts'],
    false,
  );

  expect(scripts['bench']).toBe('rig bench');
  expect(scripts['eval']).toBe('rig eval');
});

test('it adds no bench or eval script to a repo with neither', () => {
  const scripts = buildInitScripts({}, defineRig({}), ['src/a.test.ts'], false);

  expect(scripts['bench']).toBeUndefined();
  expect(scripts['eval']).toBeUndefined();
});
