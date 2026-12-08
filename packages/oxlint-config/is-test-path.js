import { basename } from 'node:path';
import isInTestUtils from './is-in-test-utils.js';

// the test-file names that rig runs
const testFileName = /[._](?:test|spec)\.[jt]sx?$/u;

export default function isTestPath(repoPath) {
  return testFileName.test(basename(repoPath)) || isInTestUtils(repoPath);
}
