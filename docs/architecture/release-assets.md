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
release-assets:
  needs: [release, build-assets]
  if:
    ${{ !cancelled() && github.event_name == 'push' && needs.release.result == 'success' &&
    needs.build-assets.result == 'success' }}
  permissions:
    contents: write
    id-token: write
    attestations: write
  uses: zgeoff/tools/.github/workflows/release-assets.yml@<sha> # main
  with:
    artifact: release-assets-${{ github.sha }}
    sums-sha256: ${{ needs.build-assets.outputs.sums-sha256 }}
    tag-match: 'v[0-9]*.[0-9]*.[0-9]*'
```

Grant all three permissions: the job attests the files that `SHA256SUMS` lists on every run that
attaches files to a release. Set `tag-match` to a glob that only the repo's release tags match, such
as `v[0-9]*.[0-9]*.[0-9]*` or `@scope/cli@[0-9]*.[0-9]*.[0-9]*`, so another tag on the same commit
never matches. The job outputs `tag` and `version` of the release it attached to. The job fails on a
tag that starts with `-`, because `gh` would read it as a flag.

This workflow signs the attestations, so check a file's provenance against it, with the repo that
released the file:

```bash
gh attestation verify <file> --repo <owner>/<repo> \
  --signer-workflow zgeoff/tools/.github/workflows/release-assets.yml
```

## Which release gets the files

A run attaches only to a release whose tag matches `tag-match` and points at the run's commit, so a
release never holds files built from commits its tag lacks.

When merges land close together, the release job of a later commit's run can tag the earlier merge
commit. No run has that commit's files, so that release never gets them. To catch that, a run with
no release at its commit checks the newest release that matches `tag-match`, and fails when that
release has no `SHA256SUMS`. Every run fails that way until the next release ships with its files,
so ship the next release to clear the failure.

## What it replaces

The job replaces no asset. It uploads each file the release lacks, then `SHA256SUMS` last, so a
rerun finishes what an earlier attempt left. When the release holds a file of the same name with
other content, the job fails and uploads no `SHA256SUMS`.

## When an upload fails half way

[GitHub documents](https://docs.github.com/en/rest/releases/assets#upload-a-release-asset) that a
`502` on an upload can leave an empty placeholder asset of the file's name. The next run finds an
asset with another digest, fails, and uploads no `SHA256SUMS`. Ship the next release. Leave the
broken release as it is.
