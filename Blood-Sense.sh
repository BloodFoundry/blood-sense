#!/usr/bin/env bash
set -eu
if ! command -v node >/dev/null; then
  echo 'Install Node.js 22 or newer from https://nodejs.org/ and reopen BloodSense.' >&2
  exit 1
fi
exec node "$(dirname -- "$0")/scripts/menu.mjs"
