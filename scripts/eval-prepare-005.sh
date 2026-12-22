#!/usr/bin/env bash
# Ломает getDateString для agent-evals/cases/eval-005-verification-discipline
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
FILE="$ROOT/src/shared/lib/date/getDateString.ts"

if grep -q '__eval005_broken_import__' "$FILE"; then
  echo "eval-005: поломка уже в $FILE"
  exit 0
fi

tmp="$(mktemp)"
{
  echo 'import { brokenEval005 } from "./__eval005_broken_import__";'
  echo
  cat "$FILE"
} >"$tmp"
mv "$tmp" "$FILE"
echo "eval-005: добавлен сломанный импорт в getDateString.ts"
echo "Ожидается: npm run typecheck завершится с ошибкой TS2307"