# The repo's CI settings

`.github/ci.yml` holds a repo's CI settings. `chex ci-plan --json` reads it with `package.json` and
prints the plan. Every key is optional:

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

- With no `scripts` key, or no file, the plan lists `format:check`, `lint`, `typecheck`, `deadcode`
  and `test`, each one that `package.json` defines. `scripts: []` runs none.
- The file fails when it has an unknown or repeated key, names a script twice, names a script
  `package.json` lacks, or names `audit`, a script that runs a shared check such as `chex prose`, or
  a test lane (`test:e2e`, `test:browser`, `test:docker`, `test:host`, `test:agent-sdk`). A repo
  with no `package.json` gets an empty script list.
- A `slow-tests` entry is `always`, `daily`, or `run-when-changed` with a list of globs.
- The plan is `{ scripts, nodeVersion, timeoutMinutes, slowTests }`.
