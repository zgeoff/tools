# Release assets

The reusable [`release-assets.yml`](../../.github/workflows/release-assets.yml) attaches the files
that a caller's test-stage job built to the GitHub release of the same commit, and attests them. It
does for release files what [`npm-publish.yml`](../../.github/workflows/npm-publish.yml) does for
npm packages.

## What the building job produces

The building job holds no credential. It uploads one artifact that holds the files and a
`SHA256SUMS` that lists each of them, and it outputs the SHA-256 of `SHA256SUMS`. The release job
checks `SHA256SUMS` against that output, then every file against `SHA256SUMS`, before it uploads
anything. It fails when the artifact holds a file that `SHA256SUMS` does not list.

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
    tag-match: 'v*'
```

Grant all three permissions: the job attests `SHA256SUMS` on every run that finds a release. Set
`tag-match` to a glob such as `@scope/cli@*` when the repo's release tags have another shape. The
job outputs `tag` and `version` of the release it attached to.

## Which release gets the files

A run attaches only to a release whose tag matches `tag-match` and points at the run's commit, so a
release never holds files built from commits its tag lacks. When a later push's run made the tag,
this run attaches nothing and warns. To recover, a person dispatches the caller's workflow with the
`tag` input set to the release, which attaches without checking the tag's commit.

## What it replaces

The job replaces no asset. It uploads each file the release lacks, then `SHA256SUMS` last, so a
rerun finishes what an earlier attempt left. When the release holds a file of the same name with
other content, the job fails and uploads no `SHA256SUMS`.
