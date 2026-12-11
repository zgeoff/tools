<div align="center">
  <h1>@zgeoff/stork</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/stork"><img src="https://img.shields.io/npm/v/@zgeoff/stork" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a> •
    <a href="../../docs/architecture/next-builds.md">Next builds</a>
  </p>
</div>

**stork** runs the release steps of a release-please repo inside its own CI jobs, such as turning
the workspace into a `-next` build of the release that is pending.

## Install

```sh
bun add -d @zgeoff/stork
```

stork runs on Bun 1.3 or later, and needs `git` on the `PATH`.

## Usage

In a CI job, before you pack the packages a second time, give each package of a component with a
pending release the release PR's version plus `-next.<run>`:

```sh
bun x stork next-versions --run "$GITHUB_RUN_NUMBER"
```

Run it in a checkout that can fetch from `origin`. The command reads the release PR's branch, by
default `release-please--branches--main`, and prints the packages it changed as JSON, or `[]` when
no release is pending. When release-please names the branch for a component, pass it:

```sh
bun x stork next-versions --run "$GITHUB_RUN_NUMBER" --release-branch release-please--branches--main--components--impz
```

## Features

- **[Next builds](../../docs/architecture/next-builds.md):** publish each passing main run as
  `<version>-next.<run>`, with sibling dependencies pinned to the same build.

## Documentation

See [docs/](../../docs/README.md).
