<div align="center">
  <h1>@zgeoff/release-manifest</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/release-manifest"><img src="https://img.shields.io/npm/v/@zgeoff/release-manifest" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**release-manifest** is the JSON Schema for `release.json`, where you list what the release ships
for [cloud](https://github.com/zgeoff/cloud) to deploy.

Cloud deploys only released artifacts. If cloud deploys your repo, as it does for nixie, impz and
atc, attach a `release.json` to each GitHub release. Check `release.json` against this schema before
uploading it. Cloud checks the file against the same schema after download.

## Install

```sh
bun add -d @zgeoff/release-manifest ajv
```

## Usage

For a release that runs two images and adds one migration, write a `release.json` like this.

```json
{
  "format": 1,
  "version": "3.4.0",
  "tag": "v3.4.0",
  "commit": "4f2c9a1e8b7d6c5a4f3e2d1c0b9a8f7e6d5c4b3a",
  "images": {
    "api": "registry.example.com/shop/api:3.4.0@sha256:9b2e7c4a1d8f3e6b5a0c9d2e7f4a1b8c3d6e5f0a9b2c7d4e1f8a3b6c5d0e9f2a",
    "worker": "registry.example.com/shop/worker:3.4.0@sha256:1a6d3f8c2e9b4a7d0c5f2e8b1a4d7c0f3e6b9a2d5c8f1e4b7a0d3c6f9e2b5a8d"
  },
  "migrations": {
    "since": "v3.3.1",
    "added": [{ "version": 42, "name": "add_order_notes" }],
    "readableByReleaseBefore": true
  }
}
```

Check `release.json` before you upload it.

```ts
import schema from '@zgeoff/release-manifest' with { type: 'json' };
import { Ajv2020 } from 'ajv/dist/2020.js';
import manifest from './release.json' with { type: 'json' };

const validate = new Ajv2020({ allErrors: true }).compile(schema);

if (!validate(manifest)) {
  throw new Error(`release.json is invalid: ${JSON.stringify(validate.errors)}`);
}
```

## Features

- **Pinned images:** In `images` and `sandboxImages`, pin every image you list by digest.
- **Migrations:** In `migrations`, see the added migrations and whether the previous release can
  read the resulting database schema.
- **Config schema:** In `configSchema`, find the schema asset's file name and which changes can
  invalidate existing configs.
- **Strict:** Add new sections to the schema first because it rejects fields it doesn't define.
- **Validation:** Use a validator that supports JSON Schema draft 2020-12.

`format` is 1. Increase it only when a reader of the old format would misread the change.
