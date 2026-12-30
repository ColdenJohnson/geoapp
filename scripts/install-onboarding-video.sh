#!/usr/bin/env bash
# Puts a rendered film into the app: scripts/install-onboarding-video.sh <folder> <id>
# Copies <id>.mp4, .cues.json, .poster.jpg and .tail.m4a (the music for the login page), and saves the picture the login
# page starts from: the film's at `handoverMs` in the cue file, or its last one. Then point assets/onboarding/videos/index.js at
# it and delete the old film: the app has just one.
set -euo pipefail
FROM="$1"; shift
TO="$(cd "$(dirname "$0")/.." && pwd)/assets/onboarding/videos"
for id in "$@"; do
  for ext in mp4 cues.json poster.jpg tail.m4a; do cp "$FROM/$id.$ext" "$TO/$id.$ext"; done
  # A film is bt709 and a JPEG bt601: without converting, the colors jump when the still takes over.
  handover="$(node -p "(require('$TO/$id.cues.json').handoverMs || 0) / 1000")"
  if [ "$handover" = 0 ]; then at=(-sseof -0.2); else at=(-ss "$handover" -t 0.02); fi
  ffmpeg -v error -y "${at[@]}" -i "$TO/$id.mp4" -update 1 -q:v 4 -vf scale=1080:-2:in_color_matrix=bt709:out_color_matrix=bt601:out_range=pc "$TO/$id.end.jpg"
  echo "installed $id"
done
npx --prefix "$TO/../../.." jest -w 1 assets/onboarding/videos
