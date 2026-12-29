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
host=http://127.0.0.1:4747
curl -fsS "$host/" | grep -F 'class="ridgeSweep"' >/dev/null
curl -fsS "$host/" | grep -F 'class="observation"' >/dev/null
verify_asset() {
  curl -fsS "$host/$1" | sha256sum | grep -q "^$2 "
}
verify_asset header.webp 14f3b8c14a0f5ef199362a298de2a91e33d1d5beb7004e5c4c914dfc01bbd6e1
verify_asset favicon.ico fad52f9bf85ec852a7bc1099029aad4446975f3bbc61bc7f5cb66b575b38aaf8
verify_asset apple-icon.png 0efc939d94740f0a2f91d4bd1c15c152bd903617a30f5ac6f1725d4d0af1a543
