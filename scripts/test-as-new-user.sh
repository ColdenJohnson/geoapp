#!/usr/bin/env bash
# Go through SideQuest as a brand-new user, as often as you like. Test database and a fake number only. Docs: docs/NEW_USER_TESTING.md.
#   scripts/test-as-new-user.sh phone         on the iPhone paired with this Mac
#   scripts/test-as-new-user.sh sim           on a simulator (SIM_NAME="iPhone 16e" for another one)
#   scripts/test-as-new-user.sh restart       start over from the first screen, like DEV > "Start over as a new user" (the app must be open)
#   scripts/test-as-new-user.sh stop          stop everything this started
#   scripts/test-as-new-user.sh build-phone   only make the iPhone build, so the first `phone` is quick
set -euo pipefail

BUNDLE=com.coldenjohnson.geode
SIM_NAME="${SIM_NAME:-iPhone 16 Pro}"
SECRET=local-dev-only-secret-0123456789abcdef
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
GEO="$(cd "$ROOT" && cd "$(git rev-parse --git-common-dir)/../.." && pwd)"
T="$GEO/.worktrees/test-user" # the backend copy, both finished builds, logs, and what is running
LOCK="$GEO/.worktrees/.onb-simulator.lock" # one simulator, and one test account, at a time (8 GB Mac)
ME=test-as-new-user
ENV_LOCAL="$ROOT/.env.local"
mkdir -p "$T"

fail() { echo "STOPPED: $*" >&2; exit 1; }
owner() { cat "$LOCK/owner" 2>/dev/null || true; }
free_port() { local p=$1; while lsof -nP -iTCP:"$p" -sTCP:LISTEN >/dev/null 2>&1; do p=$((p + 1)); done; echo "$p"; }
wait_for() { # url, process id, log, name
  for _ in $(seq 1 90); do
    curl -sf -m 3 -o /dev/null "$1" && return
    kill -0 "$2" 2>/dev/null || break
    sleep 1
  done
  tail -5 "$3" >&2; fail "$4 didn't start. The whole log: $3"
}

stop_all() {
  [ "$(owner)" = "$ME" ] || return 0
  local pid sim
  for name in metro backend; do
    pid="$(cat "$T/$name.pid" 2>/dev/null || true)"
    # The number may belong to another program by now (after a restart of the Mac).
    if [ -n "$pid" ] && ps -p "$pid" -o command= | grep -q node; then pkill -P "$pid" 2>/dev/null || true; kill "$pid" 2>/dev/null || true; fi
    rm -f "$T/$name.pid"
  done
  if [ -f "$T/sim.udid" ]; then
    sim="$(cat "$T/sim.udid")"
    xcrun simctl shutdown "$sim" 2>/dev/null || true
    killall Simulator 2>/dev/null || true
    rm -f "$T/sim.udid"
  fi
  rm -f "$T/phone.id"
  [ ! -f "$T/env.local.before" ] || mv "$T/env.local.before" "$ENV_LOCAL"
  rm -rf "$LOCK"
}

# What the native part of the app is made of: another value means the finished build is too old.
native_version() { (cd "$ROOT" && cat ios/Podfile.lock ios/SideQuest/Info.plist ios/SideQuest.xcodeproj/project.pbxproj patches/* | shasum | cut -d' ' -f1); }
build() { # iphoneos or iphonesimulator: leaves $T/<sdk>/SideQuest.app
  local out="$T/$1"
  [ "$(cat "$out/version" 2>/dev/null)" != "$(native_version)" ] || return 0
  [ "$(df -g "$T" | awk 'NR==2 {print $4}')" -ge 12 ] || fail "building the app needs 12 GB of free disk space"
  echo "Making the app. This is needed once, and takes 10 to 30 minutes."
  rm -rf "$out" "$T/derived"; mkdir -p "$out"
  local destination='generic/platform=iOS'; [ "$1" = iphoneos ] || destination='generic/platform=iOS Simulator'
  (cd "$ROOT/ios" && SKIP_BUNDLING=1 nice xcodebuild -workspace SideQuest.xcworkspace -scheme SideQuest -configuration Debug -sdk "$1" \
    -destination "$destination" -derivedDataPath "$T/derived" -jobs 4 ONLY_ACTIVE_ARCH=YES ARCHS=arm64 COMPILER_INDEX_STORE_ENABLE=NO build) > "$T/build.log" 2>&1 \
    || { grep -E '(^| )error: ' "$T/build.log" | head -5 >&2 || true; fail "the app didn't build. The whole log: $T/build.log"; }
  mv "$T/derived/Build/Products/Debug-$1/SideQuest.app" "$out/"
  rm -rf "$T/derived"
  native_version > "$out/version"
}

start_backend() { # sets URL
  local code="$T/geoapp_backend" main="$GEO/geoapp_backend" port
  if [ ! -d "$code" ]; then
    git -C "$main" worktree prune
    git -C "$main" worktree add -q --detach "$code" origin/main
  fi
  [ -d "$code/node_modules" ] || cp -Rc "$main/node_modules" "$code/" # an APFS clone: takes no disk space
  LAN="$(ipconfig getifaddr en0 || ipconfig getifaddr en1)" || fail "this Mac isn't on Wi-Fi"
  port="$(free_port 3610)"
  URL="http://$LAN:$port"
  export DOTENV_CONFIG_PATH="$main/.env" CONTACT_HASH_SECRET="$SECRET"
  # Refuses every database but `test` before a single route exists, and never sends a push.
  (cd "$code"; PORT="$port" ENABLE_DEV_ROUTES=1 DISABLE_PUSH_SCHEDULER=true DISABLE_NOTIFICATION_JOBS=true DISABLE_NOTIFICATION_MONITOR=true \
    DAILY_PROMPT_POLL_MS=86400000 nohup node -r dotenv/config -e '
      const mongoose = require("mongoose");
      const connect = mongoose.connect.bind(mongoose);
      mongoose.connect = async (...args) => {
        const result = await connect(...args);
        const { databaseName } = mongoose.connection.db;
        if (databaseName !== "test") { console.error(`refusing: database ${databaseName} is not the test database`); process.exit(1); }
        console.log("database: test");
        return result;
      };
      require("./utils/pushService").sendPushNotifications = async () => ({ attempted: 0, success: 0, failure: 0, invalid: [] });
      require("./server.js");' > "$T/backend.log" 2>&1 < /dev/null & echo $! > "$T/backend.pid")
  wait_for "$URL/healthz" "$(cat "$T/backend.pid")" "$T/backend.log" "The test server"
  # Pretend friends, an invite, and photos in the first quest.
  (cd "$code" && node -r dotenv/config scripts/seed_onboarding_qa.js --phone +16505553434) > "$T/seed.log" 2>&1 || { tail -3 "$T/seed.log" >&2; fail "couldn't add the pretend friends"; }
}

start_metro() { # sets METRO; the app reads the server's address from .env.local, which `stop` puts back
  METRO="$(free_port 8110)"
  touch "$ENV_LOCAL"
  cp "$ENV_LOCAL" "$T/env.local.before"
  { grep -vE '^[[:space:]]*EXPO_PUBLIC_(BASE|WEB)_URL' "$T/env.local.before" || true; echo "EXPO_PUBLIC_BASE_URL=$URL"; } > "$ENV_LOCAL"
  (cd "$ROOT"; EXPO_PUBLIC_BASE_URL="$URL" REACT_NATIVE_PACKAGER_HOSTNAME="$LAN" nohup node node_modules/expo/bin/cli start --dev-client --port "$METRO" > "$T/metro.log" 2>&1 < /dev/null & echo $! > "$T/metro.pid")
  wait_for "http://localhost:$METRO/status" "$(cat "$T/metro.pid")" "$T/metro.log" "Metro"
  curl -sf -m 60 -H 'expo-platform: ios' "http://localhost:$METRO/" | grep -qF "\"EXPO_PUBLIC_BASE_URL\":\"$URL\"" || fail "the app wouldn't use the test server"
  nohup caffeinate -i -w "$(cat "$T/metro.pid")" > /dev/null 2>&1 < /dev/null & # the Mac stays awake until `stop`
}

find_phone() { # prints "<id> <name>"
  xcrun devicectl list devices --json-output "$T/devices.json" > /dev/null
  python3 -I - "$T/devices.json" <<'PY'
import json, sys
phones = [d for d in json.load(open(sys.argv[1]))['result']['devices']
          if d['hardwareProperties'].get('deviceType') == 'iPhone' and d['hardwareProperties'].get('reality') == 'physical'
          and d['connectionProperties'].get('pairingState') == 'paired' and d['connectionProperties'].get('tunnelState') != 'unavailable']
if len(phones) != 1:
    sys.exit('Found %d iPhones. Connect just the one to test on with a cable, and unlock it.' % len(phones))
print(phones[0]['identifier'], phones[0]['deviceProperties']['name'].strip())
PY
}

start() { # takes the lock and starts the servers; anything that fails after this is cleaned up
  stop_all # an earlier run of this script
  mkdir "$LOCK" 2>/dev/null || fail "the simulator and the test account are in use by: $(owner). Try again later."
  echo "$ME" > "$LOCK/owner"
  trap 'code=$?; [ $code = 0 ] || stop_all' EXIT
  trap 'exit 130' INT TERM
  echo "Starting the test server and the app's code. About a minute."
  start_backend
  start_metro
}

ready() {
  cat <<EOF_READY

Ready. The app is loading; the first time takes up to a minute.
  Log in with the phone number 650-555-3434 and the code 123456. No text message is sent.
  To begin again from the video: tap DEV at the top right, then "Start over as a new user", or run this script with: restart. After the onboarding, $1 and choose "Onboarding".
  $2
  When you're done: $ROOT/scripts/test-as-new-user.sh stop
EOF_READY
}

case "${1:-}" in
  sim)
    SIM="$(xcrun simctl list devices available | grep -F "$SIM_NAME (" | grep -oE '[0-9A-F-]{36}' | head -1)" || fail "no simulator called $SIM_NAME"
    build iphonesimulator
    start
    echo "$SIM" > "$T/sim.udid"
    xcrun simctl boot "$SIM" 2>/dev/null || true
    xcrun simctl bootstatus "$SIM" > /dev/null
    for scheme in exp+geoapp sidequest; do # answers iOS's 'Open in "SideQuest"?' in advance
      xcrun simctl spawn "$SIM" defaults write com.apple.launchservices.schemeapproval "com.apple.CoreSimulator.CoreSimulatorBridge-->$scheme" "$BUNDLE"
    done
    open -a Simulator --args -CurrentDeviceUDID "$SIM"
    SIM="$SIM" METRO_PORT="$METRO" APP="$T/iphonesimulator/SideQuest.app" RESET_BACKEND_URL="$URL" "$ROOT/scripts/reset-new-user.sh" --reinstall > "$T/reset.log" 2>&1 \
      || { tail -3 "$T/reset.log" >&2; fail "couldn't reset the app"; }
    ready "press Ctrl+Cmd+Z" "While a Simulator is open, all sound on this Mac crackles. Judge the film's sound on the phone." ;;
  phone)
    PHONE="$(find_phone)" || exit 1
    NAME="${PHONE#* }"; PHONE="${PHONE%% *}"
    cat <<EOF_WARN
This puts a test version of SideQuest on "$NAME", in place of the one from TestFlight or the App Store.
Your account, friends and posted photos are not touched. Photos that are still uploading would be lost.
Before you answer: open SideQuest on the phone, go to Edit profile and log out. Then unlock the phone and keep it on this Mac's Wi-Fi.
To go back later: tap DEV > Start over (this logs the test user out), then open TestFlight, tap Install, and log in as yourself.
EOF_WARN
    read -r -p "Continue? (y/n) " answer
    [ "$answer" = y ] || { echo "Nothing was changed."; exit 0; }
    build iphoneos
    start
    RESET_BACKEND_URL="$URL" "$ROOT/scripts/reset-new-user.sh" --server-only > "$T/reset.log" 2>&1 || { tail -3 "$T/reset.log" >&2; fail "couldn't reset the test account"; }
    xcrun devicectl device install app --device "$PHONE" "$T/iphoneos/SideQuest.app" > "$T/phone.log" 2>&1 || { tail -5 "$T/phone.log" >&2; fail "couldn't install the app. Unlock the phone, connect it with a cable and try again"; }
    xcrun devicectl device process launch --terminate-existing --device "$PHONE" \
      --payload-url "exp+geoapp://expo-development-client/?url=http%3A%2F%2F$LAN%3A$METRO" -- "$BUNDLE" -EXDevMenuIsOnboardingFinished YES > "$T/phone.log" 2>&1 \
      || { tail -5 "$T/phone.log" >&2; fail "the app is installed but couldn't be opened. Unlock the phone and run this again"; }
    echo "$PHONE" > "$T/phone.id"
    ready "shake the phone" "If the phone asks about devices on your network, tap Allow. If it doesn't start with the video, use DEV > Start over once." ;;
  restart)
    [ "$(owner)" = "$ME" ] || fail "nothing is running. Start with: $0 phone"
    LINK="sidequest://dev/onboarding?action=start-over"
    if [ -f "$T/phone.id" ]; then
      xcrun devicectl device process launch --device "$(cat "$T/phone.id")" --payload-url "$LINK" "$BUNDLE" > "$T/phone.log" 2>&1 || { tail -5 "$T/phone.log" >&2; fail "couldn't reach the phone. Unlock it and try again"; }
    else
      xcrun simctl openurl "$(cat "$T/sim.udid")" "$LINK"
    fi
    echo "Starting over. The first screen is back in about 15 seconds." ;;
  build-phone) build iphoneos; echo "Ready: $T/iphoneos/SideQuest.app" ;;
  stop)
    if [ "$(owner)" = "$ME" ]; then stop_all; echo "Stopped. The simulator and the test servers are closed."; else echo "Nothing to stop."; fi ;;
  *) sed -n 2,7p "$0"; exit 2 ;;
esac
