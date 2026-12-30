# Maestro E2E flows

Run against an iOS simulator dev build pointed at a local backend.

```sh
# 1. backend (geoapp_backend): dev Mongo from its .env, port 3500
npm run dev
# 2. app: .env.local needs EXPO_PUBLIC_BASE_URL=http://localhost:3500
npx expo run:ios          # first time / after native changes
npx expo start --dev-client   # otherwise
# 3. flows
maestro test .maestro/login.yaml
```

- `login.yaml` signs in with the Firebase test number +1 650-555-3434 / 123456 (no real SMS) and lands on the Quests tab. Creates handle `e2e_tester` on first run.
- `onboarding.yaml` takes a new user through their first side quest. Run `scripts/reset-new-user.sh --server-only` before it.
- Flows without `launchApp` run against whatever is on screen, so you can chain steps without restarting.
- Tab labels are full accessibility strings: tap `"Vote, tab.*"`, not `"Vote"`.
- `maestro hierarchy --compact` dumps the current screen's labels/testIDs.
- The simulator has no camera: in `__DEV__` builds with no camera device, the shutter in `ChallengeCameraStage` returns `assets/images/sim_capture.jpg` (plain black 3:4, so simulator uploads are easy to spot).
- Interactive driving: `claude mcp add maestro -- maestro mcp --no-viewer` gives agents live tap/inspect/screenshot tools (new session required).
