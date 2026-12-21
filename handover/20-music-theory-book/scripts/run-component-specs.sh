#!/usr/bin/env bash
# Runs chosen web component specs of the checked-out repo inside the
# component test image, with the same volumes as `task test-component`.
#
#   run-component-specs.sh <include glob> [update true|false]
#
# Environment:
#   CLEAR_VITE=true  drop apps/web/node_modules/.vite first (needed after @thinklet/engine exports change)
#   COVERAGE=true    print a text coverage report
#   PREBUILD=<cmd>   run a command in apps/web before the specs, e.g. "pnpm run components"
#   EXCLUDE=<glob>   leave these specs out
#
# Run it from anywhere inside the repo. The image and its volume are the ones
# `pnpm exec task test-component` builds from apps/web/component-tests.Dockerfile;
# run that task once first when the image for the current Dockerfile is missing.
# Screenshot baselines are made only here (update=true), never on Windows or macOS.
# update=true rewrites every baseline the run touches, so narrow the glob first.
set -euo pipefail
repo="$(git rev-parse --show-toplevel)"
# Docker Desktop on Windows needs a Windows path for a bind mount; Git Bash's
# `pwd -W` gives one (a folder under Git Bash's /tmp has no other usable name).
here="$(cd "$(dirname "$0")" && { pwd -W 2> /dev/null || pwd; })"
cd "$repo"
image="thinklet-component-tests:$(git hash-object apps/web/component-tests.Dockerfile | cut -c1-12)"
volume=thinklet-component-tests
if ! docker image inspect "$image" > /dev/null 2>&1; then
  echo "Image $image is missing: run 'pnpm exec task test-component' once to build it." >&2
  exit 1
fi
MSYS_NO_PATHCONV=1 docker run --rm --init --ipc=host \
  --mount "type=bind,src=$repo,dst=/repo" \
  --mount "type=bind,src=$here,dst=/scripts,readonly" \
  --mount "type=volume,src=$volume,dst=/cache,volume-subpath=cache" \
  --mount "type=volume,src=$volume,dst=/repo/node_modules,volume-subpath=root" \
  --mount "type=volume,src=$volume,dst=/repo/apps/web/node_modules,volume-subpath=web" \
  --mount "type=volume,src=$volume,dst=/repo/apps/api/node_modules,volume-subpath=api" \
  --mount "type=volume,src=$volume,dst=/repo/packages/contracts/node_modules,volume-subpath=contracts" \
  --mount "type=volume,src=$volume,dst=/repo/packages/engine/node_modules,volume-subpath=engine" \
  --mount "type=tmpfs,dst=/repo/apps/web/.angular" \
  --env CI=true --env UPDATE_SCREENSHOTS="${2:-false}" --env INCLUDE="$1" \
  --env CLEAR_VITE="${CLEAR_VITE:-}" --env COVERAGE="${COVERAGE:-}" --env PREBUILD="${PREBUILD:-}" \
  --env EXCLUDE="${EXCLUDE:-}" \
  "$image" bash /scripts/in-image.sh
