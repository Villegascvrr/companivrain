#!/usr/bin/env bash
# Prepares a computer or a cloud environment for this brain. It can run again whenever you want, and it never stops a session.
#
#   bash scripts/setup.sh                 on your computer, in the folder of the brain
#
# In a cloud environment of Claude Code, load this file in "Setup script". It runs before the session, looks for the brain in
# the folder where it starts, and installs what settings/environment.json asks for, so that it stays in the cache of the environment.
set -u
export PYTHONUTF8=1

here="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")/.." 2>/dev/null && pwd)"
if [ ! -f "$here/scripts/environment.py" ]; then
  here=""
  for f in ./scripts/environment.py ./*/scripts/environment.py "$HOME"/*/scripts/environment.py; do
    [ -f "$f" ] && here="$(cd "$(dirname "$f")/.." && pwd)" && break
  done
fi
if [ -z "$here" ]; then
  echo "The brain is not in this folder. Nothing was prepared, and the session can go on."
  exit 0
fi
cd "$here" || exit 0

if ! command -v python3 >/dev/null 2>&1; then
  echo "This machine has no Python. Install Python 3.9 or newer, and run this again."
  exit 0
fi

# The tables are joined row by row, and not line by line.
git config merge.csvrows.driver 'python3 scripts/merge_csv.py %O %A %B %P' || true

python3 scripts/tools/install.py --wanted || true
echo
python3 scripts/environment.py check || true
exit 0
