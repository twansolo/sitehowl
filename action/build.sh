#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
npm exec --yes --package=esbuild@0.28.2 -- esbuild action/index.mjs --bundle --platform=node --target=node24 --format=cjs --outfile=action/dist/index.cjs
cp node_modules/ipaddr.js/LICENSE action/dist/ipaddr-LICENSE
