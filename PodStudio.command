#!/bin/bash
# PodStudio for Mac - double-click to run
cd "$(dirname "$0")"
if ! command -v ffmpeg >/dev/null 2>&1 && command -v brew >/dev/null 2>&1; then brew install ffmpeg; fi
if [ ! -x .venv/bin/python ]; then
  python3 -m venv .venv || { echo "Install Python 3 from python.org first"; read; exit 1; }
  .venv/bin/python -m pip install --upgrade pip -q
  .venv/bin/python -m pip install -r requirements.txt || { echo "Install failed"; read; exit 1; }
fi
.venv/bin/python -m server.update
ARGS=()
[ -n "$1" ] && ARGS=(--open "$1")
while true; do
  .venv/bin/python -m server "${ARGS[@]}"
  [ $? -eq 3 ] || break
  ARGS=(--no-browser)
done
