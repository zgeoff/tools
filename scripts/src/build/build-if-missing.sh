#!/usr/bin/env bash
# Builds one workspace package unless a build of it finished. A finished build writes
# dist/.build-complete last; each package's build starts with rm -rf dist, which removes the marker,
# so a build that stopped part way leaves none and the next run builds again. A build that bypasses
# this script writes no marker, and the next run builds once more.
# Usage: build-if-missing.sh <package-folder> <package-name>
set -euo pipefail

folder=${1:?usage: build-if-missing.sh <package-folder> <package-name>}
name=${2:?usage: build-if-missing.sh <package-folder> <package-name>}

if [ ! -f "$folder/dist/.build-complete" ]; then
  bun run --filter "$name" build
  touch "$folder/dist/.build-complete"
fi
