# Release assets

The reusable [`release-assets.yml`](../../.github/workflows/release-assets.yml) attaches the files
that a job of the caller's main run built to the GitHub release of the same commit, and attests the
files that `SHA256SUMS` lists. It does for release files what
[`npm-publish.yml`](../../.github/workflows/npm-publish.yml) does for npm packages.

## What the building job produces

Build the files in a job of the caller that runs before its `release` job and holds no credential,
so the build's code never shares a runner with a token that can write a release. Upload one artifact
that holds the files and a `SHA256SUMS` that lists each of them, and output the SHA-256 of
`SHA256SUMS` from the job. The job in `release-assets.yml` checks `SHA256SUMS` against that output,
then every file against `SHA256SUMS`, before it uploads anything. It fails when the artifact holds a
file that `SHA256SUMS` does not list.

Each row of `SHA256SUMS` is the SHA-256, two spaces and a file name of letters, digits, `.`, `_` and
`-` that starts and ends with a letter or a digit, as `sha256sum` writes it. The job fails on any
other name, because GitHub renames an asset whose name holds anything else, such as a space, or
starts or ends with a period, and the release would then lack the file that `SHA256SUMS` lists. The
job also fails on a malformed row, a NUL byte and a file listed twice.

## The caller

```yaml
on:
  push:
    branches: [main]
  workflow_dispatch:
    inputs:
      tag:
        description: The release to attach this run's files to, for recovery
        required: false

jobs:
  release-assets:
    needs: [release, build-assets]
    if:
      ${{ !cancelled() && needs.build-assets.result == 'success' && (github.event_name ==
      'workflow_dispatch' || (github.event_name == 'push' && needs.release.result == 'success')) }}
    permissions:
      contents: write
      id-token: write
      attestations: write
    uses: zgeoff/tools/.github/workflows/release-assets.yml@<sha> # main
    with:
      artifact: release-assets-${{ github.sha }}
      sums-sha256: ${{ needs.build-assets.outputs.sums-sha256 }}
      tag-match: 'v*'
      tag: ${{ inputs.tag }}
```

Grant all three permissions: the job attests the files that `SHA256SUMS` lists on every run that
finds a release. Set `tag-match` to a glob such as `@scope/cli@*` when the repo's release tags have
another shape. The job outputs `tag` and `version` of the release it attached to. Keep the
`workflow_dispatch` trigger and the `tag` input: without them, nobody can start the recovery run
below. A tag that starts with `-` fails the job.

## Which release gets the files

A push run attaches only to a release whose tag matches `tag-match` and points at the run's commit,
so a release never holds files built from commits its tag lacks. When a later push's run made the
tag, this run attaches nothing and warns.

A person's recovery dispatch is the one exception. With the `tag` input set, the run attaches to
that release with a warning, and checks neither the tag's commit nor `tag-match`. The run attaches
the files that `main`'s head built. Before you dispatch, check that no commit since the tag changed
those files.

## What it replaces

The job replaces no asset. It uploads each file the release lacks, then `SHA256SUMS` last, so a
rerun finishes what an earlier attempt left. When the release holds a file of the same name with
other content, the job fails and uploads no `SHA256SUMS`.

## When an upload fails half way

[GitHub documents](https://docs.github.com/en/rest/releases/assets#upload-a-release-asset) that a
`502` on an upload can leave an empty placeholder asset of the file's name. The next run finds an
asset with another digest, fails, and uploads no `SHA256SUMS`. Delete the placeholder from the
release, then dispatch the caller's workflow with `tag` set to the release.
