# Prereleases

To let other repos use a coming release before you ship it, such as a major whose breaking changes
you're still gathering, cut prereleases of it, such as `9.0.0-rc.1`. Each prerelease is a real
release: release-please opens its release PR, and the commit it tags ships through the repo's normal
release jobs. Every package, binary and image of that run carries the prerelease version, because
the release PR writes it into every file that holds the version, so a client and a server built from
one commit always agree.

A prerelease never moves `latest`:

- [`npm-publish.yml`](../../.github/workflows/npm-publish.yml) publishes a plain `x.y.z` version
  under npm's `latest` dist-tag, and a version with a prerelease part, such as `9.0.0-rc.1`, under
  `next`. It refuses any other version, such as one with build metadata.
- release-please marks the GitHub release as a prerelease, and GitHub never treats a prerelease as
  the latest release.
- A repo job that moves something of its own to the newest release, such as an image's `latest` tag
  or a Homebrew formula, must take the newest release from GitHub's latest release, so it skips a
  prerelease.

## Cut prereleases

Set prerelease mode on the component in `release-please-config.json`:

```json
{
  "packages": {
    ".": {
      "versioning": "prerelease",
      "prerelease": true,
      "prerelease-type": "rc"
    }
  }
}
```

Merge that change. The release PR then proposes a prerelease of the pending version: a breaking
change on `8.25.0` gives `9.0.0-rc`. Merge the release PR to ship it. After each later `feat:` or
`fix:` merge, the release PR proposes the next one: `9.0.0-rc.1`, then `9.0.0-rc.2`.

See release-please's
[versioning strategies](https://github.com/googleapis/release-please/blob/main/docs/customizing.md)
for the `prerelease` strategy. Set prerelease mode only on the components you preview. In a repo
with several components, the rest keep their plain releases.

In a repo whose release-please config uses the `node-workspace` plugin, preview only a component
that no other published component depends on. The plugin gives each dependent a plain patch release,
and bun packs its `workspace:` dependency with the prerelease version, so the dependent's users get
the prerelease under `latest`.

## Ship the final version

1. Remove `versioning`, `prerelease` and `prerelease-type` from the component.
2. Commit that change with a `Release-As:` footer set to your final version, such as
   `Release-As: 9.0.0`, and merge it. For a component in a subfolder, make the commit change a file
   in that folder too, because release-please reads a commit only for the components whose files it
   changes. Without the footer, release-please bumps from the last prerelease and keeps its suffix,
   so a `feat:` since `9.0.0-rc.1` proposes `9.1.0-rc.1`.
3. Merge the release PR.

## Use a prerelease

Pin the exact prerelease version, such as `@kite/client@9.0.0-rc.1` or `kite-host:9.0.0-rc.1`. A
range such as `^9.0.0-rc.1` also matches later prereleases and the final release.

To move to each new prerelease, give Renovate a rule that follows the `next` dist-tag for the
package:

```json
{
  "packageRules": [
    {
      "matchPackageNames": ["@kite/client"],
      "followTag": "next"
    }
  ]
}
```

Remove the rule after the final release ships. Until then, Renovate offers only what `next` holds.
