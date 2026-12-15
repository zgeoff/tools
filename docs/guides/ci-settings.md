# Change the repo's CI settings

Edit `.github/ci.yml` to change which checks run or when a job runs on `main`. Keep those settings
in sync with the jobs in `.github/workflows/main.yml`. Before you limit when a job runs, read how
the slow-test picker [chooses a comparison base](../architecture/passing-main-runs.md#the-slow-test-comparison-base).
A push run can pass even if the picker skips a job that produces a release artifact.

1. When you add or rename a job that the slow-test picker selects, update the workflow and settings
   in the same change. Use the key under `jobs` in `main.yml` as the key under `slow-tests`. For
   example, match `test-e2e` to `jobs.test-e2e` and check that the job's `if` reads `test-e2e` from
   the picker's output.

2. For `pack` and any other job that the picker controls and that builds release artifacts, keep
   `always`. Start other entries at `always` until you know which paths affect their jobs.

3. Run `bun x chex ci-plan --json` from the repo root. Expect a JSON plan. Fix any settings or
   package script errors before checking the workflow.

4. Before committing, compare the plan's `slowTests` keys with the job IDs. The plan uses only
   settings and package scripts. After committing, run `bun x chex workflows` to check the committed
   files together. If a job or key is missing, make the settings and workflow match, then check the
   corrected commit.

5. If packing was skipped and npm lacks a tagged version, restore `always` for `pack`. Follow
   [Publish from main](../../RELEASING.md#publish-from-main) to recover the missing version.
