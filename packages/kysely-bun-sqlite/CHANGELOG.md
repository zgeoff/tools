# Changelog

## [0.5.9](https://github.com/zgeoff/tools/compare/@zgeoff/kysely-bun-sqlite@0.5.8...@zgeoff/kysely-bun-sqlite@0.5.9) (2026-12-26)


### Features

* **kysely-bun-sqlite:** report worker loss once ([#1046](https://github.com/zgeoff/tools/issues/1046)) ([6cc09f1](https://github.com/zgeoff/tools/commit/6cc09f1171526e85c162e6ad418f6f88e89230b4))

## [0.5.8](https://github.com/zgeoff/tools/compare/@zgeoff/kysely-bun-sqlite@0.5.7...@zgeoff/kysely-bun-sqlite@0.5.8) (2026-12-26)


### Features

* **kysely-bun-sqlite:** add a worker-backed dialect ([#1043](https://github.com/zgeoff/tools/issues/1043)) ([8f4aa51](https://github.com/zgeoff/tools/commit/8f4aa519e13a9d902698783117078871628e2835))

## [0.5.7](https://github.com/zgeoff/tools/compare/@zgeoff/kysely-bun-sqlite@0.5.6...@zgeoff/kysely-bun-sqlite@0.5.7) (2026-12-23)


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @zgeoff/std bumped to 0.8.5

## [0.5.6](https://github.com/zgeoff/tools/compare/@zgeoff/kysely-bun-sqlite@0.5.5...@zgeoff/kysely-bun-sqlite@0.5.6) (2026-12-22)


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @zgeoff/std bumped to 0.8.4

## [0.5.5](https://github.com/zgeoff/tools/compare/@zgeoff/kysely-bun-sqlite@0.5.4...@zgeoff/kysely-bun-sqlite@0.5.5) (2026-12-21)


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @zgeoff/std bumped to 0.8.3

## [0.5.4](https://github.com/zgeoff/tools/compare/@zgeoff/kysely-bun-sqlite@0.5.3...@zgeoff/kysely-bun-sqlite@0.5.4) (2026-12-05)


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @zgeoff/std bumped to 0.8.2

## [0.5.3](https://github.com/zgeoff/tools/compare/@zgeoff/kysely-bun-sqlite@0.5.2...@zgeoff/kysely-bun-sqlite@0.5.3) (2026-11-30)


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @zgeoff/std bumped to 0.8.1

## [0.5.2](https://github.com/zgeoff/tools/compare/@zgeoff/kysely-bun-sqlite@0.5.1...@zgeoff/kysely-bun-sqlite@0.5.2) (2026-11-30)


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @zgeoff/std bumped to 0.8.0

## [0.5.1](https://github.com/zgeoff/tools/compare/@zgeoff/kysely-bun-sqlite@0.5.0...@zgeoff/kysely-bun-sqlite@0.5.1) (2026-11-30)


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @zgeoff/std bumped to 0.7.0

## [0.5.0](https://github.com/zgeoff/tools/compare/@zgeoff/kysely-bun-sqlite@0.4.0...@zgeoff/kysely-bun-sqlite@0.5.0) (2026-11-30)


### ⚠ BREAKING CHANGES

* **oxlint-config:** refuse rule switch-offs in oxlint configs ([#798](https://github.com/zgeoff/tools/issues/798))

### Features

* **oxlint-config:** refuse rule switch-offs in oxlint configs ([#798](https://github.com/zgeoff/tools/issues/798)) ([d9cff72](https://github.com/zgeoff/tools/commit/d9cff72a027cbb4ec65bd71d851df0008d972b74))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @zgeoff/std bumped to 0.6.0

## [0.4.0](https://github.com/zgeoff/tools/compare/@zgeoff/kysely-bun-sqlite@0.3.3...@zgeoff/kysely-bun-sqlite@0.4.0) (2026-11-30)


### ⚠ BREAKING CHANGES

* **oxlint-config:** refuse inline disables of the house rules ([#790](https://github.com/zgeoff/tools/issues/790))

### Features

* **oxlint-config:** refuse inline disables of the house rules ([#790](https://github.com/zgeoff/tools/issues/790)) ([5c0cd13](https://github.com/zgeoff/tools/commit/5c0cd1394b9d7b3a8b21483160a2d6397939caeb))

## [0.3.3](https://github.com/zgeoff/tools/compare/@zgeoff/kysely-bun-sqlite@0.3.2...@zgeoff/kysely-bun-sqlite@0.3.3) (2026-11-19)


### Bug Fixes

* run type-aware lint and typecheck on tsrs 0.25 fast mode ([#682](https://github.com/zgeoff/tools/issues/682)) ([cbdb98c](https://github.com/zgeoff/tools/commit/cbdb98c015528632b10456a5fdad787cef38e850))

## [0.3.2](https://github.com/zgeoff/tools/compare/@zgeoff/kysely-bun-sqlite@0.3.1...@zgeoff/kysely-bun-sqlite@0.3.2) (2026-11-07)


### Bug Fixes

* **oxlint-config:** read seed-only writes only in sql calls ([#577](https://github.com/zgeoff/tools/issues/577)) ([4e629cd](https://github.com/zgeoff/tools/commit/4e629cd4c9bd16cc2b89793ac12f6941b370b45f))

## [0.3.1](https://github.com/zgeoff/tools/compare/@zgeoff/kysely-bun-sqlite@0.3.0...@zgeoff/kysely-bun-sqlite@0.3.1) (2026-11-07)


### Features

* **oxlint-config:** add the seed-only and test-beside-seed rules ([#571](https://github.com/zgeoff/tools/issues/571)) ([7fdff02](https://github.com/zgeoff/tools/commit/7fdff02a80294ffdd1d093286fa9f56c01567b24))

## [0.3.0](https://github.com/zgeoff/tools/compare/@zgeoff/kysely-bun-sqlite@0.2.0...@zgeoff/kysely-bun-sqlite@0.3.0) (2026-10-20)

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

## [0.2.0](https://github.com/zgeoff/tools/compare/@zgeoff/kysely-bun-sqlite@0.1.0...@zgeoff/kysely-bun-sqlite@0.2.0) (2026-10-19)

### ⚠ BREAKING CHANGES

- **geo-1275:** @zgeoff/kysely-bun-sqlite exports buildBunSQLiteDriver(sqlite) in place of the
  BunSQLiteDriver class.

### Features

- **geo-1275:** add zgeoff/no-class and build tools' classes with factories
  ([#213](https://github.com/zgeoff/tools/issues/213))
  ([d186a0f](https://github.com/zgeoff/tools/commit/d186a0fd1d6c0544f36b19d3d87c0f3c8d34fd27))

## 0.1.0 (2026-10-17)

### Features

- **geo-393:** add @zgeoff/kysely-bun-sqlite, a Kysely dialect for bun:sqlite
  ([#163](https://github.com/zgeoff/tools/issues/163))
  ([877f58d](https://github.com/zgeoff/tools/commit/877f58d342c154936c50ac37ded70cc83a7fac77))
