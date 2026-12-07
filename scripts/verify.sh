#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

npm run lint
npm run check:architecture
npm run typecheck
npm run test:run
npm run build