# Changelog

## [0.3.1](https://github.com/zgeoff/tools/compare/@zgeoff/bun-test-react@0.3.0...@zgeoff/bun-test-react@0.3.1) (2026-12-21)


### Features

* give async failures one lint-enforced path ([#970](https://github.com/zgeoff/tools/issues/970)) ([13563b0](https://github.com/zgeoff/tools/commit/13563b0cac3c4673365b4fc7d0af48ceb27f66b7))

## [0.3.0](https://github.com/zgeoff/tools/compare/@zgeoff/bun-test-react@0.2.4...@zgeoff/bun-test-react@0.3.0) (2026-11-30)


### ⚠ BREAKING CHANGES

* **oxlint-config:** refuse rule switch-offs in oxlint configs ([#798](https://github.com/zgeoff/tools/issues/798))

### Features

* **oxlint-config:** refuse rule switch-offs in oxlint configs ([#798](https://github.com/zgeoff/tools/issues/798)) ([d9cff72](https://github.com/zgeoff/tools/commit/d9cff72a027cbb4ec65bd71d851df0008d972b74))

## [0.2.4](https://github.com/zgeoff/tools/compare/@zgeoff/bun-test-react@0.2.3...@zgeoff/bun-test-react@0.2.4) (2026-11-19)


### Bug Fixes

* run type-aware lint and typecheck on tsrs 0.25 fast mode ([#682](https://github.com/zgeoff/tools/issues/682)) ([cbdb98c](https://github.com/zgeoff/tools/commit/cbdb98c015528632b10456a5fdad787cef38e850))

## [0.2.3](https://github.com/zgeoff/tools/compare/@zgeoff/bun-test-react@0.2.2...@zgeoff/bun-test-react@0.2.3) (2026-11-03)

### Features

- **rig:** add programs, bench and eval, and the chex test-layout check
  ([#470](https://github.com/zgeoff/tools/issues/470))
  ([20cee2e](https://github.com/zgeoff/tools/commit/20cee2eb9d8951ef40b5e7cd507082a4b1fda853))

## [0.2.2](https://github.com/zgeoff/tools/compare/@zgeoff/bun-test-react@0.2.1...@zgeoff/bun-test-react@0.2.2) (2026-10-23)

### Bug Fixes

- **bun-test-react:** move to happy-dom 21.0.4 for a code-execution fix
  ([#322](https://github.com/zgeoff/tools/issues/322))
  ([cb45e85](https://github.com/zgeoff/tools/commit/cb45e8567a4475510e63f00eddbcc7e0c3177d4e))

## [0.2.1](https://github.com/zgeoff/tools/compare/@zgeoff/bun-test-react@0.2.0...@zgeoff/bun-test-react@0.2.1) (2026-10-17)

### Features

- **oxlint-config:** set the decided size limits and turn off the rules repos switched off by hand
  ([#136](https://github.com/zgeoff/tools/issues/136))
  ([5e2abc8](https://github.com/zgeoff/tools/commit/5e2abc83913cdda3336d82d83fb8ae1b857b8cb3))

## [0.2.0](https://github.com/zgeoff/tools/compare/@zgeoff/bun-test-react@0.1.0...@zgeoff/bun-test-react@0.2.0) (2026-10-11)

### ⚠ BREAKING CHANGES

- **oxlint-config:** zgeoff/test-beside-module reports every test file with no module beside it.
  Move the test, or add a file-level disable comment with a reason.

### Features

- **oxlint-config:** require each test file to sit beside its module
  ([#111](https://github.com/zgeoff/tools/issues/111))
  ([e71dd72](https://github.com/zgeoff/tools/commit/e71dd72c4f2ba61e4f7d463909d63059638da7f5))

## 0.1.0 (2026-09-25)

### Features

- **bun-test-react:** add bun test preloads for react client code
  ([#89](https://github.com/zgeoff/tools/issues/89))
  ([530003b](https://github.com/zgeoff/tools/commit/530003bcb72ff5c7623b277dd25b09f983cef162))
