# Setting up the browser lane

A repo that uses [`@zgeoff/rig`](../../packages/rig/README.md) gets a browser lane with no lane
script of its own: `rig browser` runs the repo's `.browser.test.ts` and `.browser.test.tsx` suites,
one file at a time in one process, against Chrome through `Bun.WebView`. The
[testing skill](https://github.com/zgeoff/skills/blob/main/skills/testing/references/system-tests.md#browser-suites)
holds the rules for the suites themselves.

## Adopt the lane

1. Add the package: `bun add -d @zgeoff/rig`.
2. Write `<module>.browser.test.ts` or `<module>.browser.test.tsx` beside its module. The suite
   opens its views with `new Bun.WebView({ backend: 'chrome' })`, and gets the Chrome that the
   lane's preload started.
3. Stage the suite with `git add <suite-path>` before `rig init` so it can add `test:browser`.
4. Run `bunx rig init`. Expect `test:browser` as `rig browser` in the repo's `package.json`, and a
   starter `rig.config.ts` when the repo has none.
5. If your suite loads a build, [set up the build](#build-what-the-suites-load). Run
   `bun run test:browser` and check that the run prints no error from the preload.

## Build what the suites load

If the suites load a build, such as a web client, define a `build:browser` script in `package.json`.
Rig runs the script once before the suites. In the script, write the build to the directory in
`RIG_BROWSER_BUILD_DIR`. In the suite, use the same variable to find the build.

## Run page code

Page code longer than one line goes through `runInPage`, which `@zgeoff/rig` exports. It takes the
view, a real function, one JSON argument, and a schema for the result:

```ts
const heading = await runInPage(
  view,
  (selector: string) => document.querySelector(selector)?.textContent ?? '',
  'h1',
  z.string(),
);
```

## Cap the lane's memory

The lane runs under `diet`. When `diet` can cap memory, it uses the host's budget by default. To set
another budget, declare it in `rig.config.ts`:

```ts
export default defineRig({ lanes: { browser: { memory: '8G' } } });
```

Never run the lane under `ulimit -v`: Chrome reserves more address space than it uses and stops
under that cap.
