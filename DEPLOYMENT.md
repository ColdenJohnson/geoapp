# DEPLOYMENT

## Local Development

### Frontend (`geoapp/`)

First build (installs native deps onto device):
```bash
npx expo run --device
```

Once built, start the dev server without rebuilding:
```bash
npx expo start
```

If you've added a new package that requires native changes (`app.json` edits, new native modules):
```bash
npx expo prebuild --clean
git checkout -- ios/ci_scripts   # prebuild --clean deletes it; Xcode Cloud fails without it
npx expo install <package>
npx pod-install ios
npx expo run --device
```

> `ios/ci_scripts/ci_post_clone.sh` is what runs `npm ci` + `pod install` on Xcode Cloud. If it's missing, archives fail immediately with "Unable to open base configuration reference file ... Pods-SideQuest.release.xcconfig".

Update `.env.local` IP to your machine's local IP before running:
```bash
ipconfig getifaddr en0
# then set EXPO_PUBLIC_BASE_URL=http://<ip>:3500 in geoapp/.env.local
```

> Both host machine and physical device must be on the same network (or VPN in China).

### Backend (`geoapp_backend/`)

```bash
npm run dev   # nodemon server.js — auto-restarts on changes
node server.js  # one-shot, no auto-restart
```

Before starting: ensure your IP is whitelisted in MongoDB Atlas (Network Access → Add IP Address). The current setting is `0.0.0.0/0` (open).

---

## Production Config

- **API URL:** `https://api.newside.quest` (Cloud Run domain mapping)
- **Web / share-link URL:** `https://newside.quest` (the `sidequest-website` project on Cloudflare; serves the site, universal links + App Store fallback)
- **Secondary domain:** `https://api.startside.quest` and `https://startside.quest` (both mapped to the Cloud Run service) — keep them working: builds up to 1.3.5 call this API, and old share links point here. On `startside.quest`, only `/`, `/support` and `/privacy` redirect to `newside.quest`
- **Legacy URL:** `https://geode-backend-834952308922.us-central1.run.app` — keep it working: app builds before the custom domain still call it, and old share links point at it
- **Health check:** `curl https://api.newside.quest/healthz/` (trailing slash required: Cloud Run reserves paths ending in `z`)
- **DNS:** `newside.quest` on Cloudflare (`api` is a DNS-only CNAME → `ghs.googlehosted.com`); `startside.quest` also on Cloudflare since 2026-12-29 (A/AAAA records on the bare domain, CNAME `api` → `ghs.googlehosted.com`; all DNS only, because Cloud Run issues the certs), still registered at Porkbun
- **GCP project:** `geoapp-fb`
- **GCP service:** `geode-backend` (Cloud Run, `us-central1`)
- **GCP account:** `coldenbjohnson@gmail.com` (authuser=1)

Frontend production URLs are set in `geoapp/.env.production`:
```
EXPO_PUBLIC_BASE_URL=https://api.newside.quest
EXPO_PUBLIC_WEB_URL=https://newside.quest
```

---

## Google Cloud Backend Deployment

### Auth (one-time / if session expired)
```bash
gcloud auth login                                         # must log in as coldenbjohnson@gmail.com
gcloud auth configure-docker us-central1-docker.pkg.dev
gcloud config set project geoapp-fb
```

> If not logged in as `coldenbjohnson@gmail.com`, tell the user to run `gcloud auth login` and select that account.

### Check Status & Logs
```bash
# Service status
gcloud run services describe geode-backend --region=us-central1

# Tail logs (agent: run this to diagnose backend errors)
gcloud run services logs read geode-backend --region=us-central1
```

---

## iOS App Store

Publishing is automated: an Xcode Cloud workflow builds and uploads to App Store Connect whenever the `publish` branch is pushed (`ios/ci_scripts/ci_post_clone.sh` installs deps on the CI runner).

To publish (agents may do this directly when asked to publish to the App Store):
```bash
git fetch origin
git push origin origin/main:publish   # fast-forward publish to the latest main
```
Track the build in App Store Connect → Xcode Cloud. Manual fallback: Xcode → device target **iOS device (arm64)** → **Product → Archive**.

**Device UDID (Xiaohouzi, iPhone 14 Plus):** `00008110-0005651401B9401E`  
Run non-interactively with: `npx expo run:ios --device 00008110-0005651401B9401E`

---

## Known TODOs

- MongoDB is open to `0.0.0.0/0` — needs static egress IP from Cloud Run to lock down. Reference: https://medium.com/@burgossrodrigo/connecting-google-cloud-run-to-an-external-mongodb-cluster-with-a-static-ip-address-8adbc6485f3b