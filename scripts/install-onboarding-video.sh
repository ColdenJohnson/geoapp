#!/usr/bin/env bash
# Puts a rendered film into the app: scripts/install-onboarding-video.sh <folder> <id>...
# Copies <id>.mp4, .cues.json and .poster.jpg, and saves the film's last frame, which the login page starts from.
set -euo pipefail
FROM="$1"; shift
TO="$(cd "$(dirname "$0")/.." && pwd)/assets/onboarding/videos"
for id in "$@"; do
  for ext in mp4 cues.json poster.jpg; do cp "$FROM/$id.$ext" "$TO/$id.$ext"; done
  ffmpeg -v error -y -sseof -0.2 -i "$TO/$id.mp4" -update 1 -q:v 4 -vf scale=1080:-2 "$TO/$id.end.jpg"
  echo "installed $id"
done
npx --prefix "$TO/../../.." jest -w 1 assets/onboarding/videos
