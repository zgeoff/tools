# Changelog

## [0.8.5](https://github.com/zgeoff/tools/compare/@zgeoff/std@0.8.4...@zgeoff/std@0.8.5) (2026-12-23)


### Features

* **std:** lock files on windows ([#1009](https://github.com/zgeoff/tools/issues/1009)) ([43a60ad](https://github.com/zgeoff/tools/commit/43a60ad0516053c34478a0e18d6b6f4712aa16d0))

## [0.8.4](https://github.com/zgeoff/tools/compare/@zgeoff/std@0.8.3...@zgeoff/std@0.8.4) (2026-12-22)


### Features

* add background-work helpers and a rule that bans void ([#982](https://github.com/zgeoff/tools/issues/982)) ([fe291cc](https://github.com/zgeoff/tools/commit/fe291cc6b0e40336da454a0dfe01f98a4adb3ee7))

## [0.8.3](https://github.com/zgeoff/tools/compare/@zgeoff/std@0.8.2...@zgeoff/std@0.8.3) (2026-12-21)


### Features

* give async failures one lint-enforced path ([#970](https://github.com/zgeoff/tools/issues/970)) ([13563b0](https://github.com/zgeoff/tools/commit/13563b0cac3c4673365b4fc7d0af48ceb27f66b7))

## [0.8.2](https://github.com/zgeoff/tools/compare/@zgeoff/std@0.8.1...@zgeoff/std@0.8.2) (2026-12-05)


### Features

* **std:** add a wait on change events with a clock deadline ([#854](https://github.com/zgeoff/tools/issues/854)) ([beb61c4](https://github.com/zgeoff/tools/commit/beb61c45806fe19985d8d54a2ecf97365952c600))

## [0.8.1](https://github.com/zgeoff/tools/compare/@zgeoff/std@0.8.0...@zgeoff/std@0.8.1) (2026-11-30)


### Bug Fixes

* **std:** check machine type unions, class prototypes and doc the proxy ([#812](https://github.com/zgeoff/tools/issues/812)) ([69716ad](https://github.com/zgeoff/tools/commit/69716ad541befdfbcecff63d70a06bdeba9e9db8))

## [0.8.0](https://github.com/zgeoff/tools/compare/@zgeoff/std@0.7.0...@zgeoff/std@0.8.0) (2026-11-30)


### ⚠ BREAKING CHANGES

* **std:** check a path proxy's shape in its return type ([#810](https://github.com/zgeoff/tools/issues/810))

### Bug Fixes

* **std:** check a path proxy's shape in its return type ([#810](https://github.com/zgeoff/tools/issues/810)) ([632cb5c](https://github.com/zgeoff/tools/commit/632cb5c0af5c46693679fa07c1d34fe0621ee54b))

## [0.7.0](https://github.com/zgeoff/tools/compare/@zgeoff/std@0.6.0...@zgeoff/std@0.7.0) (2026-11-30)


### ⚠ BREAKING CHANGES

* **std:** add a path proxy helper, and take only plain objects to copy ([#806](https://github.com/zgeoff/tools/issues/806))

### Features

* **std:** add a path proxy helper, and take only plain objects to copy ([#806](https://github.com/zgeoff/tools/issues/806)) ([8fddbd8](https://github.com/zgeoff/tools/commit/8fddbd84a0ea69e5dd5752af5790760b75009300))

## [0.6.0](https://github.com/zgeoff/tools/compare/@zgeoff/std@0.5.0...@zgeoff/std@0.6.0) (2026-11-30)


### ⚠ BREAKING CHANGES

* **oxlint-config:** refuse rule switch-offs in oxlint configs ([#798](https://github.com/zgeoff/tools/issues/798))

### Features

* **oxlint-config:** refuse rule switch-offs in oxlint configs ([#798](https://github.com/zgeoff/tools/issues/798)) ([d9cff72](https://github.com/zgeoff/tools/commit/d9cff72a027cbb4ec65bd71d851df0008d972b74))

## [0.5.0](https://github.com/zgeoff/tools/compare/@zgeoff/std@0.4.5...@zgeoff/std@0.5.0) (2026-11-30)


### ⚠ BREAKING CHANGES

* **oxlint-config:** refuse inline disables of the house rules ([#790](https://github.com/zgeoff/tools/issues/790))

### Features

* **oxlint-config:** refuse inline disables of the house rules ([#790](https://github.com/zgeoff/tools/issues/790)) ([5c0cd13](https://github.com/zgeoff/tools/commit/5c0cd1394b9d7b3a8b21483160a2d6397939caeb))

## [0.4.5](https://github.com/zgeoff/tools/compare/@zgeoff/std@0.4.4...@zgeoff/std@0.4.5) (2026-11-21)


### Features

* **std:** export the clock interface and its system implementation ([#713](https://github.com/zgeoff/tools/issues/713)) ([05437c7](https://github.com/zgeoff/tools/commit/05437c75663b1506afd00666ef9b79f55ffd14c7))

## [0.4.4](https://github.com/zgeoff/tools/compare/@zgeoff/std@0.4.3...@zgeoff/std@0.4.4) (2026-11-19)


### Bug Fixes

* run type-aware lint and typecheck on tsrs 0.25 fast mode ([#682](https://github.com/zgeoff/tools/issues/682)) ([cbdb98c](https://github.com/zgeoff/tools/commit/cbdb98c015528632b10456a5fdad787cef38e850))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @zgeoff/testing bumped to 0.3.1

## [0.4.3](https://github.com/zgeoff/tools/compare/@zgeoff/std@0.4.2...@zgeoff/std@0.4.3) (2026-11-07)


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @zgeoff/testing bumped to 0.3.0

## [0.4.2](https://github.com/zgeoff/tools/compare/@zgeoff/std@0.4.1...@zgeoff/std@0.4.2) (2026-11-05)


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @zgeoff/testing bumped to 0.2.1

## [0.4.1](https://github.com/zgeoff/tools/compare/@zgeoff/std@0.4.0...@zgeoff/std@0.4.1) (2026-11-04)


### Features

* **std:** add a cross-process lock on a file ([#509](https://github.com/zgeoff/tools/issues/509)) ([a361b80](https://github.com/zgeoff/tools/commit/a361b8090febe62aded980f7774c78539d3bc490))

## [0.4.0](https://github.com/zgeoff/tools/compare/@zgeoff/std@0.3.2...@zgeoff/std@0.4.0) (2026-11-04)


### ⚠ BREAKING CHANGES

* **testing:** @zgeoff/std no longer exports ./test-utils/*; import the test helpers from @zgeoff/testing/helpers.

### Features

* **testing:** add the helpers subpath and move shared test helpers ([#490](https://github.com/zgeoff/tools/issues/490)) ([28ca2f3](https://github.com/zgeoff/tools/commit/28ca2f382ca48cefb3f393255c8d51a77606d44c))

## [0.3.2](https://github.com/zgeoff/tools/compare/@zgeoff/std@0.3.1...@zgeoff/std@0.3.2) (2026-11-02)

### Features

- **sync:** take the shared skill text from zgeoff/skills
  ([#427](https://github.com/zgeoff/tools/issues/427))
  ([94cb4b5](https://github.com/zgeoff/tools/commit/94cb4b531c6018c099d251e7bf7ded846416d910))

## [0.3.1](https://github.com/zgeoff/tools/compare/@zgeoff/std@0.3.0...@zgeoff/std@0.3.1) (2026-10-31)

### Features

- **chex:** run each shared check as one chex subcommand
  ([#409](https://github.com/zgeoff/tools/issues/409))
  ([c7c4839](https://github.com/zgeoff/tools/commit/c7c4839335774b7c5ea1aeefaad844de218166a5))

## [0.3.0](https://github.com/zgeoff/tools/compare/@zgeoff/std@0.2.0...@zgeoff/std@0.3.0) (2026-10-20)

### ⚠ BREAKING CHANGES

- **geo-1467:** a repo on this config fails lint on each type assertion other than as const until it
  removes the assertion or adds an approved disable comment. The kysely-bun-sqlite driver throws on
  a parameter that bun:sqlite would bind as NULL.

### Features

- **geo-1467:** add the typed helpers that hold the approved casts
  ([#247](https://github.com/zgeoff/tools/issues/247))
  ([a9e17a4](https://github.com/zgeoff/tools/commit/a9e17a467df7ac6f2c85bda66c9609a99becaaf0))
- **geo-1467:** ban every type assertion other than as const
  ([#246](https://github.com/zgeoff/tools/issues/246))
  ([50bde87](https://github.com/zgeoff/tools/commit/50bde87bdf36327f5b2e1b4f4183faae9cd5e1ac))

## [0.2.0](https://github.com/zgeoff/tools/compare/@zgeoff/std@0.1.1...@zgeoff/std@0.2.0) (2026-10-19)

### ⚠ BREAKING CHANGES

- **geo-1437:** zgeoff/function-verb no longer accepts the verbs option, and the shipped config
  turns on zgeoff/verb-contract.

### Features

- **geo-1437:** name functions by the role table and add zgeoff/verb-contract
  ([#218](https://github.com/zgeoff/tools/issues/218))
  ([8b4e3fb](https://github.com/zgeoff/tools/commit/8b4e3fbd891cb4040f3325ed4734468ceab1d50a))

## [0.1.1](https://github.com/zgeoff/tools/compare/@zgeoff/std@0.1.0...@zgeoff/std@0.1.1) (2026-10-18)

### Bug Fixes

- **geo-1381:** follow shell sources across batches and run check on PRs
  ([#201](https://github.com/zgeoff/tools/issues/201))
  ([587e31d](https://github.com/zgeoff/tools/commit/587e31d4b3cdc3ba04f75b7b1cd0b4b66a8ca2c8))

## 0.1.0 (2026-10-17)

### Features

- **exact-optional:** add toExactOptional for exactOptionalPropertyTypes
  ([#141](https://github.com/zgeoff/tools/issues/141))
  ([06bc2ee](https://github.com/zgeoff/tools/commit/06bc2ee79fc893ce070ccbefb04e8af9b8480f0d))
