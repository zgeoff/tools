import { expect, test } from 'bun:test';
import { standardLanes } from './standard-lanes.ts';

test('it runs every lane but unit with one process per file', () => {
  const parallel = standardLanes.map((lane) => [lane.name, lane.parallel]);

  expect(parallel).toStrictEqual([
    ['unit', 'workers'],
    ['e2e', 1],
    ['browser', 1],
    ['docker', 1],
    ['host', 1],
    ['agent-sdk', 1],
    ['model-api', 1],
  ]);
});
