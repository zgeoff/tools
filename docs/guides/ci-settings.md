# The repo's CI settings

Write `.github/ci.yml` to choose which package scripts CI runs, the Node version, the timeout and
the slow tests. `chex ci-plan --json` reads the file with `package.json` and prints the plan, as
`{ scripts, nodeVersion, timeoutMinutes, slowTests }`. Every key is optional:

```yaml
scripts: [deadcode, format:check, lint:full, typecheck, boundaries, test]
node-version: 24 # sets up Node beside Bun; no Node when absent
timeout-minutes: 15 # 20 when absent
slow-tests:
  e2e:
    run-when-changed: [src/**, e2e/**]
  images: always
  live-api: daily
```

After you edit the file, run `chex ci-plan --json` from the repo root. It prints the plan, or a
message that names each fault and how to fix it. The [`chex` README](../../packages/chex/README.md)
lists the other subcommands.

- With no `scripts` key, or no file, the plan lists `format:check`, `lint`, `typecheck`, `deadcode`
  and `test`, each one that `package.json` defines. `scripts: []` runs none. A repo with no
  `package.json` gets an empty script list.
- The file fails when it has an unknown or repeated key, names a script twice, or names a script
  `package.json` lacks.
- Leave `audit` and any script that runs a shared check, such as `chex prose`, out of `scripts`:
  every run already makes the shared checks, so a listed one runs twice.
- Give each `run-when-changed` at least one path. The file fails on an empty list, and on a
  `slow-tests` entry that isn't `always`, `daily` or `run-when-changed`.
- Give each test lane (`test:e2e`, `test:browser`, `test:docker`, `test:host`, `test:agent-sdk`) a
  `slow-tests` entry, and leave it out of `scripts`. The file fails when `scripts` names one.
- A `slow-tests` entry is `always`, `daily`, or `run-when-changed` with a list of globs.
