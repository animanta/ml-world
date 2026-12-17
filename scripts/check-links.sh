#!/usr/bin/env bash
set -euo pipefail
# Only the particular line recording an old address may be marked historical.
status=0
matches=$(git grep -inI -e 'github[.]com/AnimaticML/' -- .) || status=$?
if (( status > 1 )); then exit "$status"; fi
if (( status == 0 )) && printf '%s\n' "$matches" | grep -iv '^[^:]*:[0-9]*:[[:space:]]*Historical:'; then
  echo "Use the current animanta repository address." >&2
  exit 1
fi
