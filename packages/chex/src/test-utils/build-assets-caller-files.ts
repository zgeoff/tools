import { buildMovedRepoFiles } from './build-moved-repo-files.ts';

// The files of a moved repo whose main.yml has a build-assets test job and an assets job after
// release, with the given condition and uses.
export function buildAssetsCallerFiles(
  condition: string,
  uses: string,
  tag = `\${{ inputs.tag }}`,
): Record<string, string> {
  const files = buildMovedRepoFiles();
  const releaseJob = '  release:';

  const main = files['.github/workflows/main.yml']
    .replace('needs: [pick-tests, checks, e2e]', 'needs: [pick-tests, checks, e2e, build-assets]')
    .replace(
      releaseJob,
      `  build-assets:\n    needs: [pick-tests, checks]\n    runs-on: ubuntu-latest\n    timeout-minutes: 10\n    steps:\n      - run: bun run build\n${releaseJob}`,
    );

  return {
    ...files,
    '.github/ci.yml':
      'slow-tests:\n  e2e:\n    run-when-changed: [src/**]\n  build-assets:\n    run-when-changed: [src/**]\n',
    '.github/workflows/main.yml': `${main}  assets:\n    needs: [build-assets, release]\n    if: ${condition}\n    uses: ${uses}\n    with:\n      artifact: release-assets\n      sums-sha256: \${{ needs.build-assets.outputs.sums-sha256 }}\n      tag-match: 'v*'\n      tag: ${tag}\n`,
  };
}
