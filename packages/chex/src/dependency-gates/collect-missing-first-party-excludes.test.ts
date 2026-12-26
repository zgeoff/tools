import { expect, test } from 'bun:test';
import { collectMissingFirstPartyExcludes } from './collect-missing-first-party-excludes.ts';

test('it reports each first-party package with no exclude', () => {
  const findings = collectMissingFirstPartyExcludes(
    { isOn: true, seconds: 604_800, excludes: ['@zgeoff/std'] },
    ['@heynixie/lantern', '@impz/client', '@wringer/core', '@zgeoff/std', 'left-pad'],
  );

  expect(findings).toStrictEqual([
    {
      path: 'bunfig.toml',
      entry: '@heynixie/lantern',
      problem:
        'the first-party package has no age-gate exclude, so bun install refuses each release younger than the gate',
    },
    {
      path: 'bunfig.toml',
      entry: '@impz/client',
      problem:
        'the first-party package has no age-gate exclude, so bun install refuses each release younger than the gate',
    },
    {
      path: 'bunfig.toml',
      entry: '@wringer/core',
      problem:
        'the first-party package has no age-gate exclude, so bun install refuses each release younger than the gate',
    },
  ]);
});

test('it reports an atcx, pepys, boxxy or stickybeak package with no exclude', () => {
  const findings = collectMissingFirstPartyExcludes(
    { isOn: true, seconds: 604_800, excludes: [] },
    ['@atcx/contract', '@boxxy/model', '@pepys/kit', '@stickybeak/cli'],
  );

  expect(findings.map((finding) => finding.entry)).toStrictEqual([
    '@atcx/contract',
    '@boxxy/model',
    '@pepys/kit',
    '@stickybeak/cli',
  ]);
});

test('it reports a first-party package whose exclude names one version', () => {
  const findings = collectMissingFirstPartyExcludes(
    { isOn: true, seconds: 604_800, excludes: ['@zgeoff/std@0.4.0'] },
    ['@zgeoff/std'],
  );

  expect(findings).toStrictEqual([
    {
      path: 'bunfig.toml',
      entry: '@zgeoff/std',
      problem:
        'the first-party package has no age-gate exclude, so bun install refuses each release younger than the gate',
    },
  ]);
});

test('it reports nothing when the repo sets no age gate', () => {
  expect(
    collectMissingFirstPartyExcludes({ isOn: false, seconds: 0, excludes: [] }, ['@zgeoff/std']),
  ).toStrictEqual([]);
});
