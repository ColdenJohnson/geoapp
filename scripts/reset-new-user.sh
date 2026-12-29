#!/usr/bin/env bash
# Reset the e2e tester (+1 650-555-3434 / 123456) to a brand-new user. Docs: docs/NEW_USER_TESTING.md.
#   scripts/reset-new-user.sh               server reset + wipe app data/keychain/permissions on the booted simulator, relaunch
#   scripts/reset-new-user.sh --reinstall   same, but uninstall + reinstall the DerivedData build (also resets notification permission)
#   scripts/reset-new-user.sh --server-only server reset only (physical phone: then kill + reopen the app)
#   scripts/reset-new-user.sh --whoami      print the tester's current uid
# Another simulator, Metro port or build: SIM=<udid> METRO_PORT=8110 APP=<path to SideQuest.app> scripts/reset-new-user.sh
# Usually quicker: "Start over as a new user" in the app's DEV panel. It keeps the Firebase user and needs a dev backend.
set -euo pipefail

BUNDLE_ID=com.coldenjohnson.geode
METRO_URL="exp+geoapp://expo-development-client/?url=http%3A%2F%2Flocalhost%3A${METRO_PORT:-8081}"
SIM="${SIM:-booted}"
DIR="$(cd "$(dirname "$0")" && pwd)"

MODE=sim
case "${1:-}" in
  "") ;;
  --reinstall) MODE=reinstall ;;
  --server-only) MODE=server ;;
  --whoami) exec node "$DIR/reset-new-user.js" --whoami ;;
  *) echo "usage: $0 [--reinstall | --server-only | --whoami]" >&2; exit 2 ;;
esac

# 1. Server: delete app data + Firebase user (refuses non-local backends).
node "$DIR/reset-new-user.js"

[ "$MODE" = server ] && { echo "Done. On a phone: kill and reopen the app."; exit 0; }

# 2. Simulator: make the app forget everything.
xcrun simctl list devices booted | grep -q Booted || { echo "No booted simulator." >&2; exit 1; }
xcrun simctl terminate "$SIM" "$BUNDLE_ID" 2>/dev/null || true

if [ "$MODE" = reinstall ]; then
  APP="${APP:-$(find ~/Library/Developer/Xcode/DerivedData -maxdepth 6 -path '*Debug-iphonesimulator/SideQuest.app' -print0 \
    | xargs -0 ls -dt 2>/dev/null | head -1)}"
  [ -n "$APP" ] || { echo "No Debug-iphonesimulator/SideQuest.app in DerivedData; run npx expo run:ios first." >&2; exit 1; }
  echo "Reinstalling $APP"
  xcrun simctl uninstall "$SIM" "$BUNDLE_ID"
  xcrun simctl install "$SIM" "$APP"
else
  DATA="$(xcrun simctl get_app_container "$SIM" "$BUNDLE_ID" data)"
  case "$DATA" in */Containers/Data/Application/*) ;; *) echo "Unexpected data container: $DATA" >&2; exit 1 ;; esac
  echo "Clearing $DATA"
  # AsyncStorage (Library/Application Support/<bundle>/RCTAsyncLocalStorage_V1), caches, prefs, documents, tmp.
  for sub in Library Documents tmp; do
    [ -d "$DATA/$sub" ] && find "$DATA/$sub" -mindepth 1 -delete
  done
  mkdir -p "$DATA/Library/Caches" "$DATA/Library/Preferences" "$DATA/Documents" "$DATA/tmp"
fi

# Skip expo-dev-menu's first-run sheet (stored in the wiped prefs) so the onboarding is what shows.
xcrun simctl spawn "$SIM" defaults write "$BUNDLE_ID" EXDevMenuIsOnboardingFinished -bool YES
# The Firebase session lives in the keychain, which survives both of the above.
xcrun simctl keychain "$SIM" reset
# Camera/photos/contacts/location. Notification permission can only be reset by --reinstall.
xcrun simctl privacy "$SIM" reset all "$BUNDLE_ID"

xcrun simctl launch "$SIM" "$BUNDLE_ID" >/dev/null
sleep 2
xcrun simctl openurl "$SIM" "$METRO_URL"
echo "Done. The app is relaunching as a new user; log in with 650-555-3434 / 123456."
echo "After creating a handle, get the new uid with: $0 --whoami"
