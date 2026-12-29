#!/bin/sh
set -eu
image=$1
arch=$2
test "$(docker image inspect --format '{{.Architecture}}' "$image")" = "$arch"
id=$(docker run -d --read-only --cap-drop ALL --security-opt no-new-privileges \
  -p 127.0.0.1:4747:4747 -v /data -e DEMO=true "$image")
trap 'docker rm -fv "$id" >/dev/null' EXIT
for attempt in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:4747/healthz >/dev/null 2>&1; then break; fi
  sleep 1
done
test "$(docker exec "$id" id -u)" != 0
curl -fsS 'http://127.0.0.1:4747/?days=7' | grep -F 'Sample data' >/dev/null
