# Keeping `testing/` out of production

Put the private packages that only tests and test tooling import in a top-level `testing/` folder.
`zgeoff/no-domain-io` and `zgeoff/no-unported-call` judge no file there.

`zgeoff/import-zones` stays generic. To refuse an import of a `testing/` package from production
code, add a zone and an edge to the rule in your repo's own `.oxlintrc.json`, as you do for
`**/test-utils/**`.

1. Set `workspaces` to `["testing/*"]`, so that an import such as `@acme/testing` resolves to its
   folder.
2. Add a `testing` zone for `testing/**` and a `code` zone for `**`.
3. Add an edge from `code` to `testing`. Its `ignore` globs name the files that may import a
   `testing/` package: your test files, your test helpers in `**/test-utils/**`, your test preload
   and `testing/**` itself.
4. Set the edge's `reason` to the fix: move the import into a test file, or move the code it needs
   out of `testing/`.

```jsonc
{
  "rules": {
    "zgeoff/import-zones": [
      "error",
      {
        "workspaces": ["testing/*"],
        "zones": { "testing": ["testing/**"], "code": ["**"] },
        "edges": [
          {
            "name": "no-testing-in-production",
            "from": ["code"],
            "to": ["testing"],
            "ignore": [
              "**/*.{test,spec}.{ts,tsx,js,jsx}",
              "**/test-utils/**",
              "<your preload>",
              "testing/**",
            ],
            "reason": " - import testing/ only from a test file: move the import into a test file, or move the code it needs out of testing/",
          },
        ],
      },
    ],
  },
}
```

Replace `<your preload>` with each file that `bunfig.toml` lists under `[test] preload`, such as
`**/test-setup.ts`.
