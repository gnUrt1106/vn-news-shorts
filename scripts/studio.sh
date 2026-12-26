#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${PORT:-4321}"
echo "Starting TRÀ ĐÁ KINH TẾ Local Studio at http://127.0.0.1:${PORT}"
exec node "${ROOT}/dashboard/server.mjs"
