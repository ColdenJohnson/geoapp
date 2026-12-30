# Testing as a brand-new user

## The easy way

One command, from `geoapp/`:

```sh
scripts/test-as-new-user.sh phone   # on your iPhone. Best: real sound, vibrations and camera
scripts/test-as-new-user.sh sim     # on the simulator. An open Simulator makes all sound on this Mac crackle
scripts/test-as-new-user.sh restart # start over from the Mac, like the DEV button. The app must be open
scripts/test-as-new-user.sh stop    # when you're done
```

- Log in with **650-555-3434**, code **123456**. No text message is sent, and only the test database is used.
- **Again from the very first screen (the notifications card, then the film):** tap **DEV** at the top right, then **Start over as a new user**. After the onboarding, shake the phone (simulator: Ctrl+Cmd+Z) and choose **Onboarding**.
- **On the phone** it replaces the TestFlight app, and asks first. Log out in SideQuest before you continue; otherwise the test version opens with your own login, and "Start over" empties your account's copy in the test database (never the real one).
- **Back to the normal app:** Start over once more, which logs the test user out. Then TestFlight > Install, and log in as yourself.

It starts its own server and Metro, adds pretend friends, and keeps its files in `Geo/.worktrees/test-user/`. `.env.local` points at that server until you run `stop`. The server's code is a copy of `geoapp_backend` `origin/main` from the first run; to update it, run `git -C <Geo>/.worktrees/test-user/geoapp_backend checkout --detach origin/main`.

The rest of this page is the same thing by hand, and details.

## Quick start: simulator

1. **Start the backend** (test database). In `geoapp_backend/`:
   ```sh
   ENABLE_DEV_ROUTES=1 CONTACT_HASH_SECRET=local-dev-only-secret-0123456789abcdef npm run dev
   ```
   Without the first setting, "Start over" doesn't work. Without the second, nobody is found through contacts.
2. **Point the app at it.** In `geoapp/.env.local`, use the local `EXPO_PUBLIC_BASE_URL` line (see "Switching dev ↔ prod backend" in `../CLAUDE.md`).
3. **Build once.** In `geoapp/`: `npm install`, then `npx expo run:ios`. Version 1.4.0 has new native parts, so an older build crashes. After that, `npx expo start` is enough.
4. **Optional: people to find.** In `geoapp_backend/`, with the same secret in front:
   ```sh
   CONTACT_HASH_SECRET=local-dev-only-secret-0123456789abcdef node scripts/seed_onboarding_qa.js --phone +16505553434
   ```
   It adds pretend friends, one invite, and photos in the first quest. `--clean` instead of `--phone ...` removes them, which is how you see the "nobody to add yet" version.
5. In the app, tap **DEV** at the top right, then **Start over as a new user**. Go through it. Log in with **650-555-3434**, code **123456** (no SMS is sent).
6. **Again?** Tap DEV during the onboarding. After it, press Ctrl+Cmd+Z and choose **Onboarding**. Start over as often as you like.

## Quick start: your phone

The simulator can't show haptics, sound with the silent switch on, screen brightness, the camera, or real contacts.

1. Phone and Mac on the same Wi-Fi. Start the backend as above.
2. In `.env.local`, use the `http://<LAN IP>:3500` line. `ipconfig getifaddr en0` prints the address.
3. Plug the phone in. In `geoapp/`: `npx expo run:ios --device`. This replaces the App Store app on the phone; your account is not touched, because this build talks to the test database.
4. Tap **DEV**, then **Start over as a new user**, and log in with the test number above. Afterwards, shake the phone to find **Onboarding** in the menu.
5. Pretend system prompts are on after starting over. To see the **real** iOS prompts, turn off "Simulated system prompts" in the DEV panel. iOS asks only once per install, so delete the app and install it again to see them another time.

What to check on the phone: the film has sound with the silent switch on; the screen gets bright for the film and goes back afterwards; vibrations follow the film; the first quest's camera; opening Messages and WhatsApp from the invite step. Also start some music before opening the app: it should stop for the film and continue once the film's music has faded out on the login page.

To go back to the normal app, delete this one and install SideQuest from the App Store.

## The DEV panel

- **Start over as a new user** empties the account you're logged in with, on the test database only: handle, photos, friends. The app then forgets everything and restarts at the first screen. The Firebase user stays, because dev and production share one Firebase project, so the uid stays the same.
- Jump to any step, or turn on Reduce Motion. The app has one film, `wall-5` "Same Sky", in `assets/onboarding/videos/`. Put another in with `scripts/install-onboarding-video.sh`. Its music needs a visible credit (CC BY 4.0, text in `VIDEO.credit`); nothing shows it now.
- **Simulated system prompts** show a copy marked "SIMULATED". Contacts then come from a made-up list that matches the pretend friends of step 4.

The same actions work as links, for Maestro and `xcrun simctl openurl`:

```
sidequest://dev/onboarding?action=start-over
sidequest://dev/onboarding?action=replay&step=contacts     # step ids: lib/onboarding/steps.js
sidequest://dev/onboarding?action=simulate&on=0
sidequest://dev/onboarding?action=reduce-motion&on=1
sidequest://dev/onboarding?action=chip&on=0                # hide the DEV chip, for screenshots
sidequest://dev/onboarding?action=finish                   # skip the rest
```

None of this exists in a release build.

## Reset the test account from outside

`scripts/reset-new-user.sh` turns the dev test account `e2e_tester` back into a brand-new user. After it runs, the next login has no account, no handle and no friends. The app shows the whole onboarding again. You don't need a new fake account, and you don't need to reinstall each time.

Test account: Firebase test number **+1 650-555-3434**, code **123456**. Firebase sends no SMS for it.

## Running it

Run it from `geoapp/`. The backend (`geoapp_backend`, `npm run dev`, test DB) must be running, and `.env.local` must point at it (see "Switching dev ↔ prod backend" in `../CLAUDE.md`).

```sh
scripts/reset-new-user.sh               # server reset, then reset the app on the booted simulator and relaunch it
scripts/reset-new-user.sh --reinstall   # same, but uninstall and reinstall the app (full fidelity)
scripts/reset-new-user.sh --server-only # server reset only (e.g. testing on your phone)
scripts/reset-new-user.sh --whoami      # print the tester's current uid
```

Then log in with the test number. Expect the "Claim your handle" screen. That screen means the account is new.

**The uid changes on every reset.** After you create the handle, run `--whoami` to get the new uid. Pass it to anything that needs it, e.g. `node scripts/seed_redesign_qa.js --uid <uid>` from `geoapp_backend/`. If no account exists yet, `--whoami` says so. It creates nothing.

## What it resets

**Server** (`scripts/reset-new-user.js`):
1. Signs in the test number through the Identity Toolkit REST API (`accounts:sendVerificationCode` then `accounts:signInWithPhoneNumber`). Test numbers need no reCAPTCHA. It uses `API_KEY` from `GoogleService-Info.plist`.
2. Calls the local backend's `DELETE /delete_account` with that ID token. This deletes the profile, handle lookup, friend edges, saved quests, streaks, push tokens and activity. The backend also tries an Admin `deleteUser`, which usually fails locally (`authDeleted=false`).
3. Calls Identity Toolkit `accounts:delete` with the same token, so the Firebase user is really gone. The next login creates a new uid.

**Simulator** (default mode):
- Terminates the app.
- Empties the app's data container (`Library/`, `Documents/`, `tmp/`) but keeps the container itself. This clears AsyncStorage (`Library/Application Support/com.coldenjohnson.geode/RCTAsyncLocalStorage_V1`), caches and preferences. It then marks the expo-dev-menu first-run sheet as seen, so the onboarding is the first thing you see.
- Resets the simulator keychain (`xcrun simctl keychain booted reset`), where Firebase keeps its session. This clears the keychain for **every app** on that simulator.
- Resets privacy permissions for the app: camera, photos, contacts and location.
- Relaunches the app pointed at Metro (`exp+geoapp://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081`). Metro must be running.

`--reinstall` uninstalls the app and installs the newest `Debug-iphonesimulator/SideQuest.app` from DerivedData. Build it first with `npx expo run:ios`.

## What it can't reset

- **Notification permission** without `--reinstall`. iOS keeps it until the app is deleted. The app's own card shows again, but the system prompt may not.
- **Photos and other content** the old account uploaded stay in the DB as orphans. Quest challenges it sent stay too. This is harmless in the test DB.
- **Other accounts' views.** Friends who had the old uid simply lose the edge.

## Resetting the test account while on a phone

1. Run `scripts/reset-new-user.sh --server-only`.
2. Kill the app and reopen it. `AuthContext` calls `reload()` on the cached Firebase user at launch. Because that user was deleted, the call fails with `auth/user-not-found`. The app then signs out and clears AsyncStorage, and you land on the login screen.
3. OS permission prompts (notifications, camera, contacts, location) only come back if you **delete the app** from the phone and reinstall it.

The deleted-account handling only reacts to `auth/user-not-found` and `auth/user-disabled`. Offline errors and normal sign-out are unchanged. Tests for it are in `hooks/__tests__/AuthContext.test.jsx`.

## Safety guards

- The script refuses to run unless the backend is local or on the LAN: `localhost`, `127.0.0.1`, `10.*`, `192.168.*` or `172.16–31.*`. It takes that backend from the uncommented `EXPO_PUBLIC_BASE_URL` in `.env.local`, or from `RESET_BACKEND_URL` if set. It never runs against the Cloud Run URL or `api.startside.quest`. This check happens before it signs in.
- It only ever signs in the hard-coded test number, and it aborts if Firebase reports a different number.
- `--whoami` deletes nothing, apart from an account that its own sign-in just created.

## Troubleshooting

- **`refusing: backend … is not local/LAN`**: `.env.local` is on prod. Switch it to dev (see `../CLAUDE.md`).
- **`backend … unreachable`**: nodemon isn't running, or the LAN IP in `.env.local` is stale. Check it with `ipconfig getifaddr en0`.
- **`… unreachable (ECONNRESET)`**: a flaky connection to googleapis (proxy or VPN). The script retries twice. Run it again.
- **A reCAPTCHA sheet appears at login**: on a fresh simulator, Firebase phone auth falls back to a web reCAPTCHA, and repeated logins make it an image challenge. Dev builds turn off app verification for the test number only (`lib/onboarding/phoneAuth.js`), so this should only happen in a release build or with another number.
- **The dev menu or the "Continue" sheet shows instead of the onboarding**: tap Continue and close the menu. `.maestro/login.yaml` handles both.
- **Maestro typed only part of the code**: `inputText` sometimes drops characters on the first launch after a reinstall. Type the rest (`inputText: "23456"`) or rerun the flow.
- **"No booted simulator"**: boot one, or use `--server-only`.

## For Claude: developing the onboarding flow

Use this loop while building the new-user onboarding journey:

1. **Reset**: run `scripts/reset-new-user.sh`. Use `--reinstall` when testing the notification prompt.
2. **Relaunch**: the script relaunches the app into Metro, so JS changes are picked up. Wait about 20 s for the bundle.
3. **Drive with Maestro**: don't use `.maestro/login.yaml` for this. It runs `clearState` and `clearKeychain`, and it creates the handle for you. Write a flow without `launchApp` that taps through the steps by `testID`. Flows without `launchApp` act on whatever is on screen, so you can chain small flows step by step. `maestro hierarchy --compact` lists the labels on the current screen.
4. **Screenshot every step**: `xcrun simctl io booted screenshot <scratchpad>/step-N.png && sips -Z 800 <scratchpad>/step-N.png`, then Read it. Compare each step with the reference app's screens and with the previous run.
5. **Restore the tester when done**: create the handle `e2e_tester`, run `scripts/reset-new-user.sh --whoami`, and re-seed with `node scripts/seed_redesign_qa.js --uid <uid>` from `geoapp_backend/`.

Another agent may be using the same simulator. If a screen is unexpected, wait and take the screenshot again before you change code.
