# Type-checking a repo in one pass

Give the repo one `typecheck` script, in the root `package.json`. It checks the whole repo in one
compiler run, plus a second run when the repo holds [browser code](#browser-code):

```json
{ "scripts": { "typecheck": "tsrs --fast -p tsconfig.json --noEmit" } }
```

1. Under `include` in the root `tsconfig.json`, list every folder that holds TypeScript and no
   browser code: each package's source and tests, `scripts/`, and the config files at the root.
2. Keep a `tsconfig.json` in each package and in `scripts/`, and give no package a `typecheck`
   script. Your editor and the type-aware lint read those configs.
3. Run the type-aware lint in CI with `--type-check`, and list `lint:full` in `.github/ci.yml`:

   ```json
   {
     "lint:full": "TSRS_FAST=1 oxlint --type-aware --type-check --report-unused-disable-directives-severity error"
   }
   ```

In one pass, a global that one package declares reaches every other file, so `typecheck` accepts
code that uses it with no import. The lint checks each file under the nearest `tsconfig.json` and
fails that code. It reads the files at the root and in `.claude/hooks/` under the root config, so
there neither check catches it. The [pre-push baseline](../../packages/chex/lefthook.yml) runs the
lint on the files your branch changes, and CI runs it on every file.

## Browser code

When a pass includes browser types, server code that reads `document` passes, and correct server
code fails because those types change `fetch`, `WebSocket` and `Blob` for every file. Check browser
code in a second pass:

1. Exclude each browser package from the root `tsconfig.json`.
2. Add a `tsconfig.web.json` at the root that includes those packages, with `DOM` in `lib` and with
   `jsx`. When one app holds all the browser code, extend that app's config and set only `types`,
   which TypeScript looks up from the root folder:

   ```json
   {
     "extends": "./apps/web/tsconfig.json",
     "compilerOptions": { "types": ["bun", "./apps/web/node_modules/vite/client"] }
   }
   ```

3. Run both passes in the script:

   ```json
   {
     "typecheck": "tsrs --fast -p tsconfig.json --noEmit && tsrs --fast -p tsconfig.web.json --noEmit"
   }
   ```

Put a package that holds `/// <reference lib="dom" />` in the browser pass too, because that line
adds browser types to its whole pass.

## Packages that publish built types

When a package's `exports` point its types at `dist/`, map its name and each exported subpath you
import to the source under `paths` in the root `tsconfig.json`, so the check needs no build. Write
each subpath out, because a wildcard also accepts imports of files the package doesn't export. Keep
`paths` out of `tsconfig.base.json`: the configs that build the packages extend it, and would then
compile their neighbours' source. See [this repo's config](../../tsconfig.json).
