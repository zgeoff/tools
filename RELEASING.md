# Releasing

You cannot replace a version after you publish it to npm. To hand off a first publish or recover an
interrupted release, follow the steps below. For the normal release flow, see the
[delivery architecture](./docs/architecture/overview.md#delivery).

## Publish a new package for the first time

Follow the
[npm-publish skill](https://github.com/zgeoff/skills/blob/main/skills/npm-publish/SKILL.md). Have
the owner or their designated publisher sign in and answer npm's prompts.

1. Add the package path and component name to `release-please-config.json`. Choose a placeholder
   version that differs from the first version release-please proposes, because CI skips versions
   already on npm.
2. From the repo root, prepare the plan with `npm-first-publish check packages/<pkg>`.
3. Give the owner the plan. Ask them to run `npm-first-publish` in their terminal to publish the
   placeholder to the public registry. Confirm the version on npm.
4. Before the first CI release, ask the owner to register the trusted publisher with
   `npm-first-publish trust packages/<pkg> main.yml --env release`.

## Publish a prerelease

Publish a prerelease only if the package has no published dependents in the workspace. The
`node-workspace` plugin can pull the prerelease into a dependent package's stable patch release.

1. In the component's `release-please-config.json` entry, set `versioning` to `prerelease`,
   `prerelease` to `true`, and `prerelease-type` to `rc`. Merge the change.
2. Merge the release PR to publish the prerelease with the npm tag `next`.
3. To publish the stable version, remove those settings and change a file in the component's folder
   in the same commit. Give that commit a footer such as `Release-As: 9.0.0`. Merge the change, then
   merge the stable release PR.

## Troubleshooting

### Resume the original run

1. If `Mint GitHub App token` fails, ask the owner to check the App installation and the credentials
   in the release workflow.
2. If the release PR stays open, use the merge step's warning to resolve failed checks or conflicts.
   If you need to merge by hand, wait for the required checks to pass and get the owner's approval.
   Expect tags after the checks on `main` pass.
3. If npm rejects trusted publishing, check whether the package exists. Ask the owner to complete
   the missing first-publish or trusted-publisher step.
4. After fixing the cause, rerun the original run's failed jobs. If a tarball is missing or its
   digest differs, rerun all jobs to pack it again.

### Recover an untagged release PR

If release-please still cannot tag a merged PR after you fix or rule out credential problems, create
the GitHub releases by hand.

1. Read the merge commit and proposed tags with `gh pr view <pr> --json mergeCommit,body`.
2. Get the owner's approval before creating releases or tags. Verify any existing releases. Check
   any existing tags against the merge commit and ask the owner to resolve any mismatch. Use the
   package's changelog for notes and create only the missing releases.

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

The normal publish job skips a version if its tag points to a different commit than the one it
packs.

1. If npm lacks a tagged version, try the tagged commit's run first. If the run cannot publish the
   version, check the version on `main`. If the version changed, ship the next release. Otherwise,
   review the changes since the tag and ask the owner whether to publish them.
2. You can permanently publish code added since the tag, because this run packs the head of `main`
   and skips the tag check. After the owner approves, dispatch the workflow with only the public
   package folders you checked. Both runs publish prereleases with the npm tag `next` and stable
   versions with `latest`.

   ```sh
   gh workflow run main.yml --ref main -f republish_paths='["packages/<pkg>"]'
   ```

3. Watch the run and confirm the versions on npm. For `PATHS names no packed package`, correct the
   paths and dispatch again. For a partial publish, fix the cause and rerun the failed jobs.
