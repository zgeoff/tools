# Changelog

## [0.6.0](https://github.com/zgeoff/tools/compare/@zgeoff/orpc-cli@0.5.11...@zgeoff/orpc-cli@0.6.0) (2026-12-25)


### ⚠ BREAKING CHANGES

* **gunshi-schema:** the field memberID gives the flag --member-id in place of --member-i-d, and orpc-cli names a command and a positional the same way.

### Bug Fixes

* **gunshi-schema:** keep an acronym whole in a flag name ([#1038](https://github.com/zgeoff/tools/issues/1038)) ([a94cec7](https://github.com/zgeoff/tools/commit/a94cec744805e99dd5c34aacb98874c498a1d143))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @zgeoff/gunshi-schema bumped to 0.3.0

## [0.5.11](https://github.com/zgeoff/tools/compare/@zgeoff/orpc-cli@0.5.10...@zgeoff/orpc-cli@0.5.11) (2026-12-25)


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @zgeoff/gunshi-schema bumped to 0.2.10
  * devDependencies
    * @zgeoff/testing bumped to 0.5.17

## [0.5.10](https://github.com/zgeoff/tools/compare/@zgeoff/orpc-cli@0.5.9...@zgeoff/orpc-cli@0.5.10) (2026-12-24)


### Features

* **orpc-cli:** take dates in an input and print them ([#1022](https://github.com/zgeoff/tools/issues/1022)) ([6be2182](https://github.com/zgeoff/tools/commit/6be218230ff3f3a8aea4bc7f0a74ab4be0f35905))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @zgeoff/gunshi-schema bumped to 0.2.9
  * devDependencies
    * @zgeoff/testing bumped to 0.5.16

## [0.5.9](https://github.com/zgeoff/tools/compare/@zgeoff/orpc-cli@0.5.8...@zgeoff/orpc-cli@0.5.9) (2026-12-23)


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @zgeoff/gunshi-schema bumped to 0.2.8
  * devDependencies
    * @zgeoff/testing bumped to 0.5.15

## [0.5.8](https://github.com/zgeoff/tools/compare/@zgeoff/orpc-cli@0.5.7...@zgeoff/orpc-cli@0.5.8) (2026-12-23)


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @zgeoff/gunshi-schema bumped to 0.2.7
  * devDependencies
    * @zgeoff/testing bumped to 0.5.14

## [0.5.7](https://github.com/zgeoff/tools/compare/@zgeoff/orpc-cli@0.5.6...@zgeoff/orpc-cli@0.5.7) (2026-12-23)


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @zgeoff/gunshi-schema bumped to 0.2.6
    * @zgeoff/std bumped to 0.8.5
  * devDependencies
    * @zgeoff/testing bumped to 0.5.13

## [0.5.6](https://github.com/zgeoff/tools/compare/@zgeoff/orpc-cli@0.5.5...@zgeoff/orpc-cli@0.5.6) (2026-12-23)


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @zgeoff/gunshi-schema bumped to 0.2.5
  * devDependencies
    * @zgeoff/testing bumped to 0.5.12

## [0.5.5](https://github.com/zgeoff/tools/compare/@zgeoff/orpc-cli@0.5.4...@zgeoff/orpc-cli@0.5.5) (2026-12-22)


### Performance Improvements

* **orpc-cli:** stop loading the mcp server to read a help line ([#1002](https://github.com/zgeoff/tools/issues/1002)) ([732bae8](https://github.com/zgeoff/tools/commit/732bae8dcbca65220512b4221cccbfbec35ec59d))

## [0.5.4](https://github.com/zgeoff/tools/compare/@zgeoff/orpc-cli@0.5.3...@zgeoff/orpc-cli@0.5.4) (2026-12-22)


### Bug Fixes

* **gunshi-schema:** accept `[]` as an empty list in a list flag ([#995](https://github.com/zgeoff/tools/issues/995)) ([fa1e369](https://github.com/zgeoff/tools/commit/fa1e3695b7d72f5e41492eaaa5f6c234457f8056))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @zgeoff/gunshi-schema bumped to 0.2.4

## [0.5.3](https://github.com/zgeoff/tools/compare/@zgeoff/orpc-cli@0.5.2...@zgeoff/orpc-cli@0.5.3) (2026-12-22)


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @zgeoff/gunshi-schema bumped to 0.2.3
  * devDependencies
    * @zgeoff/testing bumped to 0.5.11

## [0.5.2](https://github.com/zgeoff/tools/compare/@zgeoff/orpc-cli@0.5.1...@zgeoff/orpc-cli@0.5.2) (2026-12-22)


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @zgeoff/gunshi-schema bumped to 0.2.2
    * @zgeoff/std bumped to 0.8.4
  * devDependencies
    * @zgeoff/testing bumped to 0.5.10

## [0.5.1](https://github.com/zgeoff/tools/compare/@zgeoff/orpc-cli@0.5.0...@zgeoff/orpc-cli@0.5.1) (2026-12-21)


### Features

* give async failures one lint-enforced path ([#970](https://github.com/zgeoff/tools/issues/970)) ([13563b0](https://github.com/zgeoff/tools/commit/13563b0cac3c4673365b4fc7d0af48ceb27f66b7))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @zgeoff/gunshi-schema bumped to 0.2.1
    * @zgeoff/std bumped to 0.8.3
  * devDependencies
    * @zgeoff/testing bumped to 0.5.9

## [0.5.0](https://github.com/zgeoff/tools/compare/@zgeoff/orpc-cli@0.4.0...@zgeoff/orpc-cli@0.5.0) (2026-12-16)


### ⚠ BREAKING CHANGES

* **orpc-cli:** require orpc 2.0.0-beta.55 ([#949](https://github.com/zgeoff/tools/issues/949))

### Bug Fixes

* **orpc-cli:** require orpc 2.0.0-beta.55 ([#949](https://github.com/zgeoff/tools/issues/949)) ([16a6daf](https://github.com/zgeoff/tools/commit/16a6dafece01a0e5a14a940affb9ec3da59f5506))

## [0.4.0](https://github.com/zgeoff/tools/compare/@zgeoff/orpc-cli@0.3.3...@zgeoff/orpc-cli@0.4.0) (2026-12-15)


### ⚠ BREAKING CHANGES

* **orpc-cli:** a usage result of readFlagInput carries issues, each with the flag it is about, and its message is one short line. toFlagIssues maps schema-validation issues to flags.

### Features

* **orpc-cli:** name the bad flag in every usage error ([#908](https://github.com/zgeoff/tools/issues/908)) ([9878096](https://github.com/zgeoff/tools/commit/987809633fd119a7812c2d95ca9f203b78adffca))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @zgeoff/gunshi-schema bumped to 0.2.0

## [0.3.3](https://github.com/zgeoff/tools/compare/@zgeoff/orpc-cli@0.3.2...@zgeoff/orpc-cli@0.3.3) (2026-12-15)


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @zgeoff/gunshi-schema bumped to 0.1.3
  * devDependencies
    * @zgeoff/testing bumped to 0.5.8

## [0.3.2](https://github.com/zgeoff/tools/compare/@zgeoff/orpc-cli@0.3.1...@zgeoff/orpc-cli@0.3.2) (2026-12-15)


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @zgeoff/gunshi-schema bumped to 0.1.2
  * devDependencies
    * @zgeoff/testing bumped to 0.5.7

## [0.3.1](https://github.com/zgeoff/tools/compare/@zgeoff/orpc-cli@0.3.0...@zgeoff/orpc-cli@0.3.1) (2026-12-14)


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @zgeoff/gunshi-schema bumped to 0.1.1
  * devDependencies
    * @zgeoff/testing bumped to 0.5.6

## [0.3.0](https://github.com/zgeoff/tools/compare/@zgeoff/orpc-cli@0.2.0...@zgeoff/orpc-cli@0.3.0) (2026-12-07)


### ⚠ BREAKING CHANGES

* **orpc-cli:** every generated command in the snapshot gains a `path` key, so each committed snapshot changes.

### Features

* **orpc-cli:** rename or hide a generated command ([#903](https://github.com/zgeoff/tools/issues/903)) ([1a666bf](https://github.com/zgeoff/tools/commit/1a666bf160aaf07e0f92d0262d212ea8bdb05a46))

## [0.2.0](https://github.com/zgeoff/tools/compare/@zgeoff/orpc-cli@0.1.0...@zgeoff/orpc-cli@0.2.0) (2026-12-07)


### ⚠ BREAKING CHANGES

* **orpc-cli:** reserve the short version flag ([#898](https://github.com/zgeoff/tools/issues/898))

### Bug Fixes

* **orpc-cli:** reserve the short version flag ([#898](https://github.com/zgeoff/tools/issues/898)) ([7f3e220](https://github.com/zgeoff/tools/commit/7f3e22020777b927519a43941a9392fc2740c8a1))

## 0.1.0 (2026-12-07)


### Features

* **orpc-cli:** build a cli from an orpc contract ([#896](https://github.com/zgeoff/tools/issues/896)) ([497d2b9](https://github.com/zgeoff/tools/commit/497d2b97727583e248125c4f22a72109e652362e))
