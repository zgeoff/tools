# Releasing

You cannot replace a version after you publish it to npm. To hand off a first publish or recover an
interrupted release, follow the steps below. For the normal release flow, see the
[delivery architecture](./docs/architecture/overview.md#delivery).

## Publish a new package for the first time

Use the helper and recovery steps in the
[npm-publish skill](https://github.com/zgeoff/skills/blob/main/skills/npm-publish/SKILL.md). Have
the owner or their designated npm publisher sign in and answer npm's prompts.

1. Add the package path and component name to `release-please-config.json`. Choose a placeholder
   version that differs from the first version release-please will propose, because CI skips any
   version on npm.
2. From the repo root, prepare the plan with `npm-first-publish check packages/<pkg>`.
3. Hand the plan to the owner and ask them to run `npm-first-publish` in their terminal to publish
   the placeholder to the public registry. Then confirm the version on npm.
4. When the first CI release is ready, confirm that the package exists on npm. Ask the owner to
   register the trusted publisher for the caller workflow and environment with
   `npm-first-publish trust packages/<pkg> main.yml --env release`.

## Publish a prerelease

Publish prereleases only for packages that no other published workspace package depends on. The
`node-workspace` plugin can pull a prerelease into a stable patch release of a package that depends
on it.

1. In the component's `release-please-config.json` entry, set `versioning` to `prerelease`,
   `prerelease` to `true`, and `prerelease-type` to `rc`. Merge the change.
2. Merge the release PR to publish the prerelease under `next`.
3. To publish the stable version, remove those settings. In the same commit, change a file in the
   component's folder and include a footer such as `Release-As: 9.0.0`. Merge the change, then
   merge the stable release PR.

## Troubleshooting

### Resume the original run

1. If `Mint GitHub App token` fails, ask the owner to check the App installation, the
   `RELEASE_APP_ID` repository variable, and the `RELEASE_APP_PRIVATE_KEY` secret in the `release`
   environment.
2. If the release PR stays open, read the merge step's warning and resolve the failed checks or
   conflicts. If you need a manual merge, get the owner's approval after the required checks pass.
   After the merge triggers a run on `main`, expect release tags once that run's checks pass.
3. If npm rejects trusted publishing, check whether the package exists. Ask the owner to complete
   the missing first-publish or trusted-publisher step.
4. After fixing the cause, rerun the failed jobs of the original run. You can resume a partial
   publish because the publish job skips versions already on npm. If the tarball is missing or its
   digest differs, rerun all jobs to pack the tarball again.

### Recover an untagged release PR

If release-please still cannot tag a merged PR after you fix or rule out credential problems, create
the GitHub releases by hand.

1. Read the merge commit and proposed tags with `gh pr view <pr> --json mergeCommit,body`.
2. Get the owner's approval before publishing GitHub releases and creating any missing tags. Check
   any existing tag against the merge commit. If a tag points elsewhere, ask the owner to resolve
   the mismatch. Use the package's changelog section for the notes. If a previous attempt created
   some releases, verify them and create only the missing ones.

   ```sh
   gh release create '<tag>' --target '<merge-sha>' --title '<tag>' --notes-file '<notes-file>'
   ```

   For a prerelease, add `--prerelease` so GitHub keeps the current latest release.

3. After every release and tag is in place, mark the PR tagged so release-please stops retrying.

   ```sh
   gh pr edit '<pr>' --remove-label 'autorelease: pending' --add-label 'autorelease: tagged'
   ```

4. If npm still lacks a version, follow [Publish from main](#publish-from-main).

### Publish from main

In a normal run, the publish job requires the version's tag to point to the commit it packs. If a
later push tags an earlier merge, the publish job skips the version because the two commits differ.

1. If npm lacks a tagged version, try the run for the tagged commit first. If that run cannot
   publish the tagged version, check the version on `main`. If the version has changed, ship the
   next release. Otherwise, review the changes since the tag and ask the owner whether to publish
   them.
2. You can permanently publish code added since the tag because the run packs the head of `main` and
   skips the tag check. Once the owner approves, dispatch the workflow with only the package folders
   you checked. In both normal and recovery runs, the publish job uses `next` for prerelease
   versions such as `9.0.0-rc.1` and `latest` for stable versions.

   ```sh
   gh workflow run main.yml --ref main -f republish_paths='["packages/<pkg>"]'
   ```

3. Watch the run and confirm the requested versions on npm. If you see the error
   `PATHS names no packed package`, list only public package folders and dispatch the workflow
   again. If the run publishes only some of the requested versions, fix the cause and rerun the
   failed jobs of that dispatch.
