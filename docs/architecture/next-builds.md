# Next builds

A repo that opts in publishes its packages from each passing main run as a prerelease of the release
that is pending, under npm's `next` dist-tag. Another repo can then depend on what main holds before
the release ships, without a git link and without cutting the release. A build's version is
`<release PR version>-next.<main run number>`, such as `9.0.0-next.1234`. release-please's open
release PR already holds the next version, and the run number orders the builds, because npm
compares a numeric prerelease part as a number. The `latest` dist-tag only ever moves with a real
release.

```mermaid
flowchart LR
  pack[pack job: release tarballs] --> next[stork next-versions] --> packnext[pack job: next tarballs]
  packnext --> publish[npm-publish.yml with dist-tag: next]
  release[release job] --> publish
  publish --> npm[(npm, next dist-tag)]
```

For the main run and its release job, see [CI](./ci.md). For how Renovate bumps first-party
packages, see [Dependency updates](./dependency-updates.md).

## Where the version comes from

[`stork next-versions`](../../packages/stork) reads `.release-please-manifest.json` on the release
PR's branch at origin and compares it with main's. A component whose version on the branch is above
main's has a release pending, and each public package in that component gets the branch's version
with `-next.<run>`. A component with no pending release keeps its version, so its packages get no
next build. When the branch is missing, no release is pending, and the command changes nothing.
Comparing the versions also stops a stale release branch, one that outlived its merge, from
producing a next build that sorts below the release it already shipped.

The pack job runs in the test stage, before the release job, and holds no credential. The command
therefore reads the release PR as the previous run left it, which has two consequences:

- The first build after a merge that changes the pending version, such as a breaking change, still
  carries the old version. The builds still sort in order, because each pending version is higher
  than the one before.
- The first releasable merge after a release gets no next build, because its run opens the release
  PR only in the release job. The next merge gets one.

Run the command in a checkout that can fetch from origin. A public repo needs no token. A private
repo's pack job needs a checkout that keeps its read token.

## Sibling dependencies

`bun pm pack` fills a `workspace:` range from `bun.lock`, which still holds main's versions. Without
a fix, `@impz/client@9.0.0-next.1234` would depend on the 8.25.0 build of a sibling package.
`stork next-versions` therefore also writes each `workspace:` range in `dependencies`,
`peerDependencies` and `optionalDependencies` that names a sibling with a next version as that exact
version. Publish every sibling that a next build names, or its install fails.

## The two packs

The caller packs the plain release tarballs first, then runs `stork next-versions` and packs again
into a second folder, with a second `packed` list. The release tarballs stay as they are, so a run
whose commit has a release tag still publishes that release. Both packs come from the one build that
the run tested. Only the `version`, the sibling ranges and the dist-tag fields of `package.json`
differ: stork sets `publishConfig.tag` to `next` and drops a top-level `tag`, because npm takes
either over `--tag`.

The caller then calls [`npm-publish.yml`](../../.github/workflows/npm-publish.yml) a second time,
with `dist-tag: next` and the second list, after its release job passed on a push. The publish
script skips each version that isn't `<x.y.z>-next.<run>`, and publishes each other one with
`--tag next`. It checks no release tag, because the run number in the version already identifies the
run that built it. When any package's `next` tag holds a later run, the script publishes none of the
run, so a rerun of an older run never moves `next` back, and never pairs a package with a sibling
build that npm lacks. When npm can't read a package's dist-tags, the script publishes nothing and
fails. When a tarball's `package.json` sets a dist-tag other than `next`, it skips that package,
publishes the rest, and fails. A latest publish refuses any version but a plain `x.y.z`, so a next
build can never move `latest`. Both calls run in the same caller workflow file and `release`
environment, so the package's trusted publisher on npm covers both.

```yaml
npm-publish-next:
  needs: [release, pack]
  if: >-
    ${{ !cancelled() && github.event_name == 'push' && needs.release.result == 'success' &&
    needs.pack.result == 'success' && needs.pack.outputs.next-packed != '[]' }}
  concurrency:
    group: publish
    cancel-in-progress: false
    queue: max
  permissions:
    contents: read
    id-token: write
  uses: zgeoff/tools/.github/workflows/npm-publish.yml@<sha>
  with:
    artifact: npm-next-tarballs-${{ github.sha }}
    packed: ${{ needs.pack.outputs.next-packed }}
    dist-tag: next
```

## Consumers

Pin a next build exactly, such as `"@impz/client": "9.0.0-next.1234"`, and give Renovate a package
rule with `followTag: "next"` for the package. Renovate then opens a pull request for each new
build, so the consumer's CI tests each one. Renovate follows the tag strictly. After a release
ships, the `next` tag still points at the last build until the next releasable merge publishes a
newer one, and the consumer stays on that build until then. To go back to releases, remove the rule
and pin the release. `bun install` needs the package in the consumer's `minimumReleaseAgeExcludes`,
as for any first-party package.
