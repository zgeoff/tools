import { expect, test } from 'bun:test';
import { isGateRefusal } from './is-gate-refusal.ts';
import type { GhPrCommand } from './types.ts';

function setupTest() {
  const create: GhPrCommand = {
    subcommand: 'create',
    folder: '/work/repo',
    repo: { kind: 'none' },
    setsText: true,
    asksHelp: false,
  };

  return { create, installed: { hasChexPr: true, originSlug: 'owner/name' } };
}

test.each([
  { case: 'a create in a repo with chex pr', override: {}, facts: {}, refused: true },
  {
    case: 'a create in a repo whose chex lacks pr',
    override: {},
    facts: { hasChexPr: false },
    refused: false,
  },
  {
    case: 'a create in a folder the hook cannot tell',
    override: { folder: null },
    facts: {},
    refused: false,
  },
  {
    case: 'an edit that sets a title or a body',
    override: { subcommand: 'edit' },
    facts: {},
    refused: true,
  },
  {
    case: 'an edit that sets only labels',
    override: { subcommand: 'edit', setsText: false },
    facts: {},
    refused: false,
  },
  {
    case: 'a create that asks for help',
    override: { asksHelp: true },
    facts: {},
    refused: false,
  },
  {
    case: 'a command for the origin repo',
    override: { repo: { kind: 'named', repo: 'Owner/Name' } },
    facts: {},
    refused: true,
  },
  {
    case: 'a command for another repo',
    override: { repo: { kind: 'named', repo: 'owner/other' } },
    facts: {},
    refused: false,
  },
  {
    case: 'a command for a repo when the origin is unknown',
    override: { repo: { kind: 'named', repo: 'owner/name' } },
    facts: { originSlug: undefined },
    refused: false,
  },
  {
    case: 'a command whose repo the shell fills in',
    override: { repo: { kind: 'unknown' } },
    facts: {},
    refused: false,
  },
])('it decides $case: refused is $refused', (row) => {
  const ctx = setupTest();

  expect(
    isGateRefusal({ ...ctx.create, ...row.override }, { ...ctx.installed, ...row.facts }),
  ).toBe(row.refused);
});
