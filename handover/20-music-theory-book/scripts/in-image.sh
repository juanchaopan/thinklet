#!/usr/bin/env bash
# Runs inside the component test image: installs, builds the packages and
# runs the specs chosen by run-component-specs.sh.
set -euo pipefail
cd /repo
node_version="v$(tr -d '[:space:]' < .node-version)"
node_dir="/cache/node-$node_version-linux-x64"
if [ "$(node --version)" != "$node_version" ]; then
  export PATH="$node_dir/bin:$PATH"
fi
pnpm_version="$(node --print "require('./package.json').packageManager.split('@')[1]")"
export PATH="/cache/pnpm-$pnpm_version/bin:$PATH"
pnpm install --frozen-lockfile --reporter=append-only --store-dir /repo/node_modules/.pnpm-store
pnpm --filter "./packages/**" run build
cd apps/web
if [ "${CLEAR_VITE:-}" = true ]; then rm -rf node_modules/.vite; fi
if [ -n "${PREBUILD:-}" ]; then eval "$PREBUILD"; fi
pnpm exec ng test --watch=false ${COVERAGE:+--coverage --coverage-reporters=text} --include "${INCLUDE}" ${EXCLUDE:+--exclude "${EXCLUDE}"}
