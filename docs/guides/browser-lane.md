# Setting up the browser lane

Use [`@zgeoff/rig`](../../packages/rig/README.md) to run browser suites without writing a lane
script. Run the repo's `.browser.test.ts` and `.browser.test.tsx` suites with `rig browser`.
Rig runs one file at a time in a single process and uses `Bun.WebView` to run the suites against
Chrome. Follow the
[testing skill](https://github.com/zgeoff/skills/blob/main/skills/testing/references/system-tests.md#browser-suites)
when you write the suites.

## Adopt the lane

1. Add the package with `bun add -d @zgeoff/rig`.
2. Write `<module>.browser.test.ts` or `<module>.browser.test.tsx` beside its module. Open views
   with `new Bun.WebView({ backend: 'chrome' })` to use the Chrome instance that the lane's preload
   starts.
3. Stage the suite with `git add <suite-path>` before you run `rig init` so Rig can add
   `test:browser`.
4. Run `bunx rig init`. In the repo's `package.json`, expect a `test:browser` script that runs
   `rig browser`. If the repo had no `rig.config.ts`, expect a starter file.
5. If your suite loads a build, [set up the build](#build-what-the-suites-load). Run
   `bun run test:browser`. Confirm that your suite ran and passed.

## Build what the suites load

If the suites load a build, such as a web client, define `build:browser` in `package.json`.
In the script, write the build to the directory in `RIG_BROWSER_BUILD_DIR`. Load the build from
that directory in the suites. Rig sets the variable for both and runs the script once before the
suites.

## Run page code

For page code longer than one line, use `runInPage` from `@zgeoff/rig`. Pass the view, the function
to run, one JSON argument, and a schema for the result.

```ts
const heading = await runInPage(
  view,
  (selector: string) => document.querySelector(selector)?.textContent ?? '',
  'h1',
  z.string(),
);
```

## Cap the lane's memory

Rig runs the lane under `diet`. When `diet` can cap memory, it uses the host's budget by default.
If you need a different budget, set it in `rig.config.ts`.

```ts
export default defineRig({ lanes: { browser: { memory: '8G' } } });
```

Never run the lane under `ulimit -v`. The cap stops Chrome based on how much address space it
reserves, and Chrome reserves more than it uses.
