# Workflow rules for a moved repo

A repo has moved to the two-workflow CI when a job under `.github/workflows/` calls `checks.yml`
from `zgeoff/tools`. In `tools` itself, the repo whose `origin` remote is `zgeoff/tools`, a job that
calls `./.github/workflows/checks.yml` counts. A repo with its own `checks.yml` that is not `tools`
has not moved. `chex workflows` checks a moved repo against the eight rules below. It applies none
of them to a repo that has not moved, and keeps the `CHECKS_PROFILE` heavy-check rule there. In a
moved repo, `main-only-job-in-pr` replaces that rule, and `main-run-concurrency` replaces the
job-level concurrency rule for release jobs in `main.yml`.

Each finding starts with the rule's name and a colon, followed by what is wrong and how to fix it.
The rules read across files, so when you name a workflow, `.github/ci.yml`, `package.json` or a
lefthook file, the check reads every workflow and hook file of a moved repo.

To see a `pr.yml` and a `main.yml` that pass these rules, read the ci-design skill's
[workflow files](https://github.com/zgeoff/skills/blob/main/skills/ci-design/references/workflow-files.md).
The [CI settings guide](./ci-settings.md) says what `.github/ci.yml` holds.

| Rule                       | Catches, and the fix                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `main-only-job-in-pr`      | A job in a pull request workflow that runs on a runner other than ubuntu x64, including one a matrix picks, uses KVM, a VM, ZFS or systemd, builds an image, or is a test-lane matrix. Move it to `main.yml`.                                                                                                                                                                                                                          |
| `pr-gate-missing`          | `pr.yml` without a `checks` job that calls `checks.yml`, or a `pr` job that calls `pr-gate.yml`, needs every other job, has exactly `if: always()` and passes `needs: ${{ toJSON(needs) }}`. Call both workflows from `zgeoff/tools`, and add what is missing.                                                                                                                                                                         |
| `main-run-concurrency`     | A `main.yml` group other than the shared expression written inside `${{ }}`, a `cancel-in-progress` that is not `false` on the workflow or on a job, or `queue: max` on the workflow. Use the shared group, never cancel, and queue only in the release job.                                                                                                                                                                           |
| `main-run-shape`           | `main.yml` not named `Main`, without a `checks.yml` call or a `pick-tests.yml` call, with a slow test that lacks either call in its own `needs` or a `slow-tests` entry, or a job that builds an image or a binary without the `always` entry. Fix the name, the calls, the `needs` or the entry.                                                                                                                                      |
| `release-shape`            | A job in the `release` environment, or the job `release`, whose `if` is not a conjunction of the push check, `!cancelled()` and a check that no `needs` job failed or was cancelled; a `release` job that skips a test job in its `needs`; or the `release` environment outside `main.yml`. Write the full condition, list every test job in the `release` job's `needs`, and move a job in the `release` environment into `main.yml`. |
| `path-filter`              | `paths` or `paths-ignore` on a trigger, or a PR job that skips on its files with an action, a `github-script` file listing or a `git diff --name-only` whose output a job keeps. Use `paths-changed.yml`.                                                                                                                                                                                                                              |
| `hook-check-missing-in-ci` | A pre-push command in `lefthook.yml` or `lefthook.yaml` that runs a package script that `.github/ci.yml` does not list and that is not made only of shared checks. List the script, or drop it from the hook.                                                                                                                                                                                                                          |
| `publish-outside-release`  | `npm publish`, `bun publish`, `pnpm publish`, `changeset publish` or a call to `npm-publish.yml` outside the release job and the jobs that need it. Publish from the release job.                                                                                                                                                                                                                                                      |

A job that needs the release job counts as part of the release unless its `if` calls `always()`,
`cancelled()` or `failure()` without requiring `needs.<job>.result == 'success'`.

In `tools`, `npm-publish.yml` and every workflow but `main.yml` with a job in the `release`
environment count as shared release workflows, which `release-shape` and `publish-outside-release`
skip.

## Turn a rule off

Write `# chex-allow <rule>: <reason>` on a job's key line, or on the line above it. For a rule on
the whole workflow, write it above `on:` or `concurrency:`. For `hook-check-missing-in-ci`, write it
on the command's line in the lefthook file, or above it. Only a YAML comment counts: the same text
inside a value or a block scalar turns off nothing. A comment with no reason, or with a rule name
that does not exist, is a finding itself.
