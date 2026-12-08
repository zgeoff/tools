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

Grant all three permissions: the job attests the files that `SHA256SUMS` lists after it attaches
them to a release. Set `tag-match` to a glob that only the repo's release tags match, such as
`v[0-9]*.[0-9]*.[0-9]*` or `@scope/cli@[0-9]*.[0-9]*.[0-9]*`, and check it against the repo's tag
names. The job fails when more than one matching tag points at the commit, when the tag has no
`MAJOR.MINOR.PATCH` version at its end, and when the tag starts with `-`, because `gh` would read it
as a flag. The job outputs `tag` and `version` of the release it attached to, and leaves both empty
when no release is at the commit.

Queue the caller's push runs in one concurrency group that never cancels a run, as every main run
does. The job then knows that the run that made the newest release has finished its upload.

To check a downloaded file's provenance, log in to `gh`, then run the command below with the repo
that released the file. This workflow signs the attestations, so name it as the signer:

```bash
gh attestation verify <file> --repo <owner>/<repo> \
  --signer-workflow zgeoff/tools/.github/workflows/release-assets.yml
```

## Which release gets the files

A run attaches only to a release whose tag matches `tag-match` and points at the run's commit, so a
release never holds files built from commits its tag lacks.

When merges land close together, the release job of a later commit's run can tag the earlier merge
commit after that commit's own run found no tag there. No later run attaches files to it. To catch
that, a run with no release at its commit checks the newest non-draft release that matches
`tag-match`, and fails when that release has no uploaded `SHA256SUMS`. Ship the next release to
clear the failure.

## What it replaces

The job replaces no asset. It uploads each file the release lacks, then `SHA256SUMS` last. When the
release holds a file of the same name with other content, the job fails and uploads no `SHA256SUMS`.

## When an upload fails half way

If GitHub leaves an empty placeholder asset after a `502` on an upload, ship the next release.
[GitHub documents](https://docs.github.com/en/rest/releases/assets#upload-a-release-asset) that
placeholder, and the job fails on it, because its digest differs from the file's. The old release
stays without its files.
