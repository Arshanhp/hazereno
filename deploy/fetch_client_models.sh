#!/usr/bin/env bash
# Downloads browser-side inference libraries to the frontend so runtime/model assets are same-origin.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FRONT="${1:-$ROOT/frontend}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# Pinned package versions make client behavior reproducible.
ORT_VERSION="1.17.3"
MEDIAPIPE_VERSION="0.4.1675469240"

echo "→ Downloading onnxruntime-web $ORT_VERSION"
curl -fsSL "https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-${ORT_VERSION}.tgz" -o "$TMP/ort.tgz"
mkdir -p "$TMP/ort" "$FRONT/onnxruntime"
tar -xzf "$TMP/ort.tgz" -C "$TMP/ort"
cp "$TMP/ort/package/dist/ort.min.js" "$FRONT/onnxruntime/ort.min.js"
find "$TMP/ort/package/dist" -maxdepth 1 -type f \( -name 'ort-wasm*.wasm' -o -name 'ort-wasm*.mjs' -o -name 'ort-wasm*.js' \) -exec cp {} "$FRONT/onnxruntime/" \;

echo "→ Downloading MediaPipe Hands $MEDIAPIPE_VERSION"
curl -fsSL "https://registry.npmjs.org/@mediapipe/hands/-/hands-${MEDIAPIPE_VERSION}.tgz" -o "$TMP/hands.tgz"
mkdir -p "$TMP/hands" "$FRONT/mediapipe/hands"
tar -xzf "$TMP/hands.tgz" -C "$TMP/hands"
cp -a "$TMP/hands/package/." "$FRONT/mediapipe/hands/"

# Human.js models/runtime are installed by the existing fetch_human.sh helper.
mkdir -p "$FRONT/models/face"
if [[ -z "${ARCFACE_MODEL_URL:-}" ]]; then
  echo "! Set ARCFACE_MODEL_URL to a legally authorized w600k_mbf.onnx file URL to fetch the face model."
  echo "  Or manually put the licensed file at $FRONT/models/face/w600k_mbf.onnx"
else
  curl -fL "$ARCFACE_MODEL_URL" -o "$FRONT/models/face/w600k_mbf.onnx"
fi

test -s "$FRONT/onnxruntime/ort.min.js"
test -s "$FRONT/mediapipe/hands/hands.js"
chmod -R a+rX "$FRONT/onnxruntime" "$FRONT/mediapipe"
echo "✓ Client runtimes installed under $FRONT/."
