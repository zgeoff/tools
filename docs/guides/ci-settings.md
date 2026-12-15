# Change the repo's CI settings

Edit `.github/ci.yml` to change which checks run or when a job runs on `main`. Keep those settings
in sync with the jobs in `.github/workflows/main.yml`. Before you limit when a job runs, read how
the
[slow-test picker chooses what to compare](../architecture/passing-main-runs.md#the-slow-test-comparison-base).
A push run can pass even if the picker skips a job that produces a release artifact.

1. When you add or rename a job selected by the slow-test picker, update its workflow and settings
   in the same change. Use the key under `jobs` in `main.yml` as the key under `slow-tests`. For
   example, match `test-e2e` to `jobs.test-e2e` and check that its `if` reads the same key from the
   picker's output.

2. Set `always` for jobs that produce release artifacts, including the job that packs npm tarballs.
   Start other jobs at `always` until you know which paths can affect them.

3. Run `bun x chex ci-plan --json` from the repo root. Expect a JSON plan. Fix any settings or
   package script errors before checking the workflow.

4. Compare the plan's `slowTests` keys with the job IDs before committing. The plan uses only
   settings and package scripts. After committing, run `bun x chex workflows` to check the committed
   files together. If a job or key is missing, update the files so they match and check the
   corrected commit.

5. If packing was skipped and npm lacks a tagged version, restore `always` for `pack`. Follow
   [Publish from main](../../RELEASING.md#publish-from-main) to recover the missing version.
