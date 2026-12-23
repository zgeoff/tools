import { expect, test } from 'bun:test';
import { network } from '../../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('#seed gives a workflow with no id one that no seed took', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln' });

  const one = ctx.github.workflowRuns.seed({
    repo: 'acme/kiln',
    workflow: 'one.yml',
    workflowID: 1,
    runNumber: 4,
  });

  const two = ctx.github.workflowRuns.seed({ repo: 'acme/kiln', workflow: 'two.yml' });
  const next = ctx.github.workflowRuns.seed({ repo: 'acme/kiln', workflow: 'one.yml' });

  expect([one.workflowID, two.workflowID, next.workflowID, next.runNumber]).toStrictEqual([
    1, 2, 1, 5,
  ]);
});

test('#seed refuses the id of another workflow', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln' });
  ctx.github.workflowRuns.seed({ repo: 'acme/kiln', workflow: 'one.yml' });

  expect(() =>
    ctx.github.workflowRuns.seed({ repo: 'acme/kiln', workflow: 'two.yml', workflowID: 1 }),
  ).toThrow();
});

test('#seed refuses another id for a workflow file that has one', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln' });
  ctx.github.workflowRuns.seed({ repo: 'acme/kiln', workflow: 'one.yml', workflowID: 10 });

  expect(() =>
    ctx.github.workflowRuns.seed({ repo: 'acme/kiln', workflow: 'one.yml', workflowID: 11 }),
  ).toThrow();

  expect(ctx.github.workflowRuns.list()).toHaveLength(1);
});

test('#update refuses another id for one run of a workflow', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln' });
  ctx.github.workflowRuns.seed({ id: 1, repo: 'acme/kiln', workflow: 'one.yml', workflowID: 10 });
  ctx.github.workflowRuns.seed({ id: 2, repo: 'acme/kiln', workflow: 'one.yml' });

  expect(() => ctx.github.workflowRuns.update(2, { workflowID: 11 })).toThrow();
  expect(ctx.github.workflowRuns.read(2)?.workflowID).toBe(10);
});

test('#update takes a new workflow id and run number out of those a later seed counts', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln' });
  ctx.github.workflowRuns.seed({ id: 1, repo: 'acme/kiln', workflow: 'one.yml' });
  ctx.github.workflowRuns.update(1, { workflowID: 2, runNumber: 5 });

  const two = ctx.github.workflowRuns.seed({ repo: 'acme/kiln', workflow: 'two.yml' });
  const next = ctx.github.workflowRuns.seed({ repo: 'acme/kiln', workflow: 'one.yml' });

  expect([two.workflowID, next.runNumber]).toStrictEqual([3, 6]);
});
