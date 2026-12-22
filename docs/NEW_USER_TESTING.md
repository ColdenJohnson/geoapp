# Testing as a brand-new user

`scripts/reset-new-user.sh` turns the dev test account `e2e_tester` back into a brand-new user. After it runs, the next login has no account, no handle and no friends. The app shows the intro video, the username screen, the tutorial and the permission explainers again. You don't need a new fake account, and you don't need to reinstall each time.

Test account: Firebase test number **+1 650-555-3434**, code **123456**. Firebase sends no SMS for it.

## Running it

Run it from `geoapp/`. The backend (`geoapp_backend`, `npm run dev`, test DB) must be running, and `.env.local` must point at it (see "Switching dev ↔ prod backend" in `../CLAUDE.md`).

```sh
scripts/reset-new-user.sh               # server reset, then reset the app on the booted simulator and relaunch it
scripts/reset-new-user.sh --reinstall   # same, but uninstall and reinstall the app (full fidelity)
scripts/reset-new-user.sh --server-only # server reset only (e.g. testing on your phone)
scripts/reset-new-user.sh --whoami      # print the tester's current uid
```

Then log in with the test number. Expect the "Create a username" screen. That screen means the account is new.

**The uid changes on every reset.** After you create the handle, run `--whoami` to get the new uid. Pass it to anything that needs it, e.g. `node scripts/seed_redesign_qa.js --uid <uid>` from `geoapp_backend/`. If no account exists yet, `--whoami` says so. It creates nothing.

## What it resets

**Server** (`scripts/reset-new-user.js`):
1. Signs in the test number through the Identity Toolkit REST API (`accounts:sendVerificationCode` then `accounts:signInWithPhoneNumber`). Test numbers need no reCAPTCHA. It uses `API_KEY` from `GoogleService-Info.plist`.
2. Calls the local backend's `DELETE /delete_account` with that ID token. This deletes the profile, handle lookup, friend edges, saved quests, streaks, push tokens and activity. The backend also tries an Admin `deleteUser`, which usually fails locally (`authDeleted=false`).
3. Calls Identity Toolkit `accounts:delete` with the same token, so the Firebase user is really gone. The next login creates a new uid.

**Simulator** (default mode):
- Terminates the app.
- Empties the app's data container (`Library/`, `Documents/`, `tmp/`) but keeps the container itself. This clears AsyncStorage (`Library/Application Support/com.coldenjohnson.geode/RCTAsyncLocalStorage_V1`), caches and preferences. It then marks the expo-dev-menu first-run sheet as seen, so the intro video is the first thing you see.
- Resets the simulator keychain (`xcrun simctl keychain booted reset`), where Firebase keeps its session. This clears the keychain for **every app** on that simulator.
- Resets privacy permissions for the app: camera, photos, contacts and location.
- Relaunches the app pointed at Metro (`exp+geoapp://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081`). Metro must be running.

`--reinstall` uninstalls the app and installs the newest `Debug-iphonesimulator/SideQuest.app` from DerivedData. Build it first with `npx expo run:ios`.

## What it can't reset

- **Notification permission** without `--reinstall`. iOS keeps it until the app is deleted. The app's own "Stay in the loop" explainer shows again, but the system prompt may not.
- **Photos and other content** the old account uploaded stay in the DB as orphans. Quest challenges it sent stay too. This is harmless in the test DB.
- **Other accounts' views.** Friends who had the old uid simply lose the edge.

## Physical phone (your own dev build)

1. Run `scripts/reset-new-user.sh --server-only`.
2. Kill the app and reopen it. `AuthContext` calls `reload()` on the cached Firebase user at launch. Because that user was deleted, the call fails with `auth/user-not-found`. The app then signs out and clears AsyncStorage, and you land on the login screen.
3. Kill and reopen it once more to also see the intro video. The first reopen read the "intro seen" flag before the clear happened.
4. OS permission prompts (notifications, camera, contacts, location) only come back if you **delete the app** from the phone and reinstall it.

The deleted-account handling only reacts to `auth/user-not-found` and `auth/user-disabled`. Offline errors and normal sign-out are unchanged. Tests for it are in `hooks/__tests__/AuthContext.test.jsx`.

## Safety guards

- The script refuses to run unless the backend is local or on the LAN: `localhost`, `127.0.0.1`, `10.*`, `192.168.*` or `172.16–31.*`. It takes that backend from the uncommented `EXPO_PUBLIC_BASE_URL` in `.env.local`, or from `RESET_BACKEND_URL` if set. It never runs against the Cloud Run URL or `api.startside.quest`. This check happens before it signs in.
- It only ever signs in the hard-coded test number, and it aborts if Firebase reports a different number.
- `--whoami` deletes nothing, apart from an account that its own sign-in just created.

## Troubleshooting

- **`refusing: backend … is not local/LAN`**: `.env.local` is on prod. Switch it to dev (see `../CLAUDE.md`).
- **`backend … unreachable`**: nodemon isn't running, or the LAN IP in `.env.local` is stale. Check it with `ipconfig getifaddr en0`.
- **`… unreachable (ECONNRESET)`**: a flaky connection to googleapis (proxy or VPN). The script retries twice. Run it again.
- **A reCAPTCHA sheet appears at login**: on a fresh simulator, Firebase phone auth falls back to a web reCAPTCHA, and repeated logins make it an image challenge. Dev builds turn off app verification for the test number only (`screens/LoginScreen.jsx`), so this should only happen in a release build or with another number.
- **The dev menu or the "Continue" sheet shows instead of the intro**: tap Continue and close the menu. `.maestro/login.yaml` handles both.
- **Maestro typed only part of the code**: `inputText` sometimes drops characters on the first launch after a reinstall. Type the rest (`inputText: "23456"`) or rerun the flow.
- **"No booted simulator"**: boot one, or use `--server-only`.

## For Claude: developing the onboarding flow

Use this loop while building the new-user onboarding journey:

1. **Reset**: run `scripts/reset-new-user.sh`. Use `--reinstall` when testing the notification prompt.
2. **Relaunch**: the script relaunches the app into Metro, so JS changes are picked up. Wait about 20 s for the bundle.
3. **Drive with Maestro**: don't use `.maestro/login.yaml` for this. It runs `clearState` and `clearKeychain`, and it creates the handle for you. Write a flow without `launchApp` that taps through the intro (`(SKIP|NEXT)>`). Then enter the phone number (id `phone-number-input`, `6505553434`, "Send verification text"), the code `123456`, and stop at each onboarding screen. Flows without `launchApp` act on whatever is on screen, so you can chain small flows step by step. `maestro hierarchy --compact` lists the labels on the current screen.
4. **Screenshot every step**: `xcrun simctl io booted screenshot <scratchpad>/step-N.png && sips -Z 800 <scratchpad>/step-N.png`, then Read it. Compare each step with the reference app's screens and with the previous run.
5. **Restore the tester when done**: create the handle `e2e_tester`, run `scripts/reset-new-user.sh --whoami`, and re-seed with `node scripts/seed_redesign_qa.js --uid <uid>` from `geoapp_backend/`.

Another agent may be using the same simulator. If a screen is unexpected, wait and take the screenshot again before you change code.

**Future idea (not built):** a dev-only `EXPO_PUBLIC_ONBOARDING_STEP=<step>` override that jumps straight to one onboarding step, like the existing `EXPO_PUBLIC_FORCE_APP_TUTORIAL_STEP`. It would let you iterate on one screen without a full reset each time.
