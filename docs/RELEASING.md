# Releasing: backend to prod, app to the App Store

The whole release from start to finish. Claude can do every step. The user only has to say go and, after Apple approves, check the app.

## 1. Backend to prod
1. **Keep old app builds working.** Follow `geoapp_backend/docs/BACKEND_RELEASES.md`: audit the builds in users' hands, put the compat shims in `utils/legacyCompat.js` with a removal date 2 weeks out, and add a dated TODO.
2. **Set up new secrets first.** Use Secret Manager and attach them to Cloud Run. The auto-deploy runs `gcloud run services update --image`, which keeps existing env vars and secrets.
   ```bash
   export CLOUDSDK_CORE_PROJECT=geoapp-fb CLOUDSDK_CORE_ACCOUNT=coldenbjohnson@gmail.com   # gcloud's default account is someone else
   gcloud secrets create NAME --replication-policy=automatic --data-file=-
   gcloud secrets add-iam-policy-binding NAME --member=serviceAccount:834952308922-compute@developer.gserviceaccount.com --role=roles/secretmanager.secretAccessor
   gcloud run services update geode-backend --region=us-central1 --update-secrets=NAME=NAME:latest
   ```
3. **Deploy by pushing to the backend's `main`.** The Cloud Build trigger builds the image and deploys it. Watch it with `gcloud builds list --limit=1`.
   - If the new revision fails to start, Cloud Run keeps serving the old one.
   - Check that it's up with `curl https://api.newside.quest/healthz/` (keep the trailing slash). Check `https://api.startside.quest/healthz/` too: older builds still use it.
4. **Smoke test prod twice:** once with old-app requests (no `X-App-Version` header), once with new-app requests (`X-App-Version: <version>`). For a token, use `voter@bevotes.example.test` (see CLAUDE.md).
5. **Run the migrations** listed in `geoapp/TODO.md`.
   - Prod DB connection: `MONGO_URI="$(gcloud secrets versions access latest --secret=MONGO_URI)" node scripts/<script>.js`.
   - Do a dry run first, then `--apply --expect-db geode_prod`.
   - Undo files go in `Geo/prod-migration-undo/`.
   - **Scripts that need Cloud Storage access** have to run as a Cloud Run job, because the local default credentials belong to another account. Use the deployed image and the service's service account:
     ```bash
     gcloud run jobs create JOB --region=us-central1 --image=<image from services describe> --command=node \
       --args=scripts/X.js,--apply --set-secrets=MONGO_URI=MONGO_URI:latest \
       --service-account=834952308922-compute@developer.gserviceaccount.com --task-timeout=3600 --max-retries=0 --execute-now --wait
     ```

## 2. App to the App Store
1. **The backend the app needs must be live before you submit**, because App Review tests against prod.
2. **Production URLs:** Xcode Cloud builds read `geoapp/.env.production` (`https://api.newside.quest`). `.env.local` is gitignored, so it never reaches the cloud build. Only a manual local archive would pick up `.env.local`, which overrides `.env.production`; switch it to prod first in that case.
3. **Version:**
   - Set the marketing version in `app.json` and `ios/SideQuest/Info.plist` (`CFBundleShortVersionString`).
   - Xcode Cloud sets the build number to its run number.
   - You can reuse a version that never went live. That includes one that was pulled from review, whose state is `DEVELOPER_REJECTED`.
4. **Push.** Fast-forward `main` to the release commit; that starts TestFlight. Then run `git push origin origin/main:publish`, which starts the Xcode Cloud workflow that builds and uploads to App Store Connect.
5. **Submit through the App Store Connect API.** Use `~/.appstoreconnect/asc.py` to read and `~/.appstoreconnect/asc_write.py METHOD /v1/path 'json'` to write. The app id is `6753264647`.
   1. Find the build with `/v1/builds?filter[app]=6753264647&filter[version]=<run number>`. Wait until `processingState` is `VALID`.
   2. Get or create the version:
      - `GET /v1/apps/6753264647/appStoreVersions`
      - to create one: `POST /v1/appStoreVersions` with `versionString`, platform `IOS`, and the app relationship
   3. Attach the build with `PATCH /v1/appStoreVersions/<id>/relationships/build`.
   4. Set "What's New" with `PATCH /v1/appStoreVersionLocalizations/<id>` and `whatsNew`.
   5. **Next version only (first one on `newside.quest`):** set the new URLs. App Store Connect still has the old GitHub Pages and `startside.quest` ones. Later versions copy them, so delete this step afterwards.
      - Support URL `https://newside.quest/support` and marketing URL `https://newside.quest`: `PATCH /v1/appStoreVersionLocalizations/<id>` with `supportUrl` and `marketingUrl`.
      - Privacy policy URL `https://newside.quest/privacy`: `PATCH /v1/appInfoLocalizations/<id>` with `privacyPolicyUrl`. Find the id through `GET /v1/apps/6753264647/appInfos`, using the editable appInfo, then `GET /v1/appInfos/<id>/appInfoLocalizations`.
   6. Submit:
      - `POST /v1/reviewSubmissions` with platform `IOS` and the app
      - `POST /v1/reviewSubmissionItems` with the appStoreVersion
      - `PATCH /v1/reviewSubmissions/<id>` with `submitted: true`
   - **Screenshots:** they go on the version page (Previews and Screenshots), not in "Asset Library", which takes promotional assets of other sizes. iPhone 6.5" is 1284×2778. To replace a set, in order, run `python3 ~/.appstoreconnect/asc_screenshots.py <appScreenshotSet id> a.png b.png ...`. List the sets with `GET /v1/appStoreVersionLocalizations/<id>/appScreenshotSets`.
   - **To pull a version from review:** `PATCH /v1/reviewSubmissions/<id>` with `canceled: true`.
6. **After submitting, nothing manual is needed.** The version's `releaseType` decides whether it goes live as soon as it's approved. Check review status with `GET /v1/apps/6753264647/appStoreVersions?limit=1`.

**App icon and product-page header:** the source files and upload-ready PNGs are in [`docs/brand/`](brand/README.md).

## 3. After approval
- On the date in `geoapp/TODO.md` ("Remove legacy compat"), follow step 4 of `BACKEND_RELEASES.md`.
