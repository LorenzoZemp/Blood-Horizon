#!/usr/bin/env bash
set -euo pipefail
export PATH="$HOME/.blood/bin:$PATH"
if [ -z "${BLOOD_CC:-}" ] && [ -x "/opt/homebrew/opt/llvm/bin/clang" ]; then
  export BLOOD_CC="/opt/homebrew/opt/llvm/bin/clang"
fi
if [ -z "${BLOOD_WASM_LD:-}" ] && [ -x "/opt/homebrew/opt/lld/bin/wasm-ld" ]; then
  export BLOOD_WASM_LD="/opt/homebrew/opt/lld/bin/wasm-ld"
fi

if [ "${USE_WASM_OPT:-1}" = "1" ]; then
  for tool in wasm-opt wasm-dis wasm-as; do
    if ! command -v "$tool" >/dev/null 2>&1; then
      echo "Missing $tool. Install Binaryen or use USE_WASM_OPT=0 for a debug build." >&2
      exit 1
    fi
  done
fi

echo "Building game.wasm with Blood (--target wasm32-unknown-unknown --emit cdylib --opt z)..."
blood build blood_horizon.root --target wasm32-unknown-unknown --emit cdylib --opt z -o game.raw.wasm </dev/null

RAW_BEFORE=$(wc -c < game.raw.wasm | tr -d ' ')
echo "Pre-wasm-opt size: ${RAW_BEFORE} bytes"

if [ "${USE_WASM_OPT:-1}" = "1" ]; then
  # Restructure control flow, then shrink the resulting code again.
  wasm-opt -Oz --flatten --rereloop -Oz \
    --traps-never-happen \
    --ignore-implicit-traps \
    --converge \
    --merge-similar-functions \
    --reorder-functions \
    --low-memory-unused \
    --strip-debug \
    --strip-producers \
    --enable-simd \
    --enable-bulk-memory \
    --enable-nontrapping-float-to-int \
    --enable-sign-ext \
    --enable-mutable-globals \
    --enable-multivalue \
    --enable-reference-types \
    game.raw.wasm -o game.raw.wasm </dev/null
  # Pool across functions after -Oz, which would otherwise inline these again.
  wasm-dis game.raw.wasm --all-features | python3 tools/pool_floats.py | \
    wasm-as - --all-features -o game.raw.wasm
fi

RAW_BYTES=$(wc -c < game.raw.wasm | tr -d ' ')
if [ "${USE_WASM_OPT:-1}" = "1" ] && [ "$RAW_BYTES" -ge 100000 ]; then
  echo "Build is ${RAW_BYTES} bytes. game.wasm must be below 100000 bytes." >&2
  exit 1
fi
mv game.raw.wasm game.wasm
GZIP_BYTES=$(gzip -9 -n -c game.wasm | wc -c | tr -d ' ')
RAW_KB=$(python3 -c "print(f'{${RAW_BYTES}/1000:.2f}')")
GZIP_KB=$(python3 -c "print(f'{${GZIP_BYTES}/1000:.2f}')")
echo "Final game.wasm raw size:  ${RAW_BYTES} bytes (${RAW_KB} KB)"
echo "Final game.wasm gzip size: ${GZIP_BYTES} bytes (${GZIP_KB} KB)"
