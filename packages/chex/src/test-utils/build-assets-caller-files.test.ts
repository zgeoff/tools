import { expect, test } from 'bun:test';
import { buildAssetsCallerFiles } from './build-assets-caller-files.ts';

test('#buildAssetsCallerFiles adds the assets job after release, with the condition and uses', () => {
  const files = buildAssetsCallerFiles(`\${{ x }}`, './a.yml');

  expect(files['.github/workflows/main.yml']).toContain(
    `  assets:\n    needs: [build-assets, release]\n    if: \${{ x }}\n    uses: ./a.yml\n`,
  );
});

test('#buildAssetsCallerFiles makes release need build-assets', () => {
  const files = buildAssetsCallerFiles('true', './a.yml');

  expect(files['.github/workflows/main.yml']).toContain(
    'needs: [pick-tests, checks, e2e, build-assets]',
  );
});
