# Releasing

Hand off a first npm publish or recover an interrupted release with the steps below. For the normal
release flow, see the [delivery architecture](./docs/architecture/overview.md#delivery). You cannot
replace a version after you publish it to npm.

## Publish a new package for the first time

Follow the
[npm-publish skill](https://github.com/zgeoff/skills/blob/main/skills/npm-publish/SKILL.md) for the
helper and its recovery steps. The owner or their designated npm publisher must sign in and answer
npm's prompts.

1. Choose a placeholder version. Check that release-please will propose a different version for the
   first CI publish, because the publish job skips versions already on npm.
2. From the repo root, prepare the plan with `npm-first-publish check packages/<pkg>`.
3. Hand the plan to the owner. The `npm-first-publish` command publishes the placeholder to the
   public registry. Ask the owner to run it in their terminal, then confirm the version on npm.
4. When the first CI release is ready, ask the owner to register the trusted publisher with
   `npm-first-publish trust packages/<pkg> main.yml --env release`. npm must already have the
   package. The trusted publisher must match the caller workflow and environment.

## Troubleshooting

### Resume the original run

1. If `Mint GitHub App token` fails, ask the owner to check the App installation, the
   `RELEASE_APP_ID` repository variable, and the `RELEASE_APP_PRIVATE_KEY` secret in the `release`
   environment.
2. If the release PR stays open, read the merge step's warning and resolve the failed checks or
   conflicts. If you need a manual merge, get the owner's approval after the required checks pass.
   The merge's push to `main` triggers tagging after the run's checks pass.
3. If npm rejects trusted publishing, check whether the package exists and have the owner complete
   the first-publish or trusted-publisher step that is missing.
4. After fixing the cause, rerun the failed jobs of the original run. npm skips versions it already
   has, so a partial publish can resume. If the tarball is missing or its digest differs, rerun the
   whole run to pack it again.

### Recover an untagged release PR

If release-please still cannot tag a merged PR after you fix or rule out credential problems, create
the GitHub releases by hand.

1. Read the merge commit and proposed tags with `gh pr view <pr> --json mergeCommit,body`.
2. Get the owner's approval before publishing GitHub releases and creating any missing tags. Check
   any existing tag against the merge commit and ask the owner to resolve a mismatch. Use the
   package's changelog section for the notes. If a previous attempt created some releases, verify
   them and create only the missing ones.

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

A normal publish requires the version's tag at the packed commit. If a later push tags an earlier
merge, the publish job skips the version because the two commits differ.

1. If npm lacks a tagged version, try the run for the tagged commit first. If that run cannot
   publish it, check the version on `main`. If the version has changed, ship the next release.
   Otherwise, review what changed since the tag and ask the owner whether to publish those changes.
2. When you run this command, you can permanently publish code added since the tag because the run
   packs the head of `main` and skips the tag check. Once the owner approves, dispatch with only the
   package folders you checked. In both normal and recovery runs, the publish job uses `next` for
   prerelease versions such as `9.0.0-rc.1` and `latest` for stable versions.

   ```sh
   gh workflow run main.yml --ref main -f republish_paths='["packages/<pkg>"]'
   ```

3. Watch the run and confirm the requested versions on npm. If you see
   `PATHS names no packed package`, list only public package folders and dispatch again. If only
   some versions publish, fix the cause and rerun the failed jobs of that dispatch.
