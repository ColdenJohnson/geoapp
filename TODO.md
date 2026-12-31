# Open items

Things deferred during the redesign. Add new items as they come up.

## Daily drop push: on for everyone since 2026-12-29
`DAILY_DROP_PUSH_UIDS=all` on Cloud Run (unset = nobody, or a comma-separated list of uids). Turn it off with `gcloud run services update geode-backend --region=us-central1 --remove-env-vars=DAILY_DROP_PUSH_UIDS`.
- **It can arrive late:** Cloud Run has no minimum instances, so a drop waits until the server is active (2026-12-28: 21 minutes late). A minimum of 1 instance with CPU always on, or a Cloud Scheduler ping at 9:00 ET, would fix it.
- On 1.3.5 a tap only opens the app, because that build ignores the Quests route.
- If Expo rejects a whole batch without tickets, the push is marked as sent and not retried (`claimAndSend` in `geoapp_backend/utils/dailyPromptNotices.js`).
- **Keep the queue filled:** the 2026-12-29 drop was the last one queued.

## Owner: left over from the 2026-12-29 release
Backend and website are live, and 1.3.6 (338) was submitted for review on 2026-12-29. Check the review status of 1.3.6 with `GET /v1/apps/6753264647/appStoreVersions?limit=1`; it goes live by itself once approved.
- **Confirm the admin inbox:** open Cloudflare's email in `hq_sidequest@proton.me` and click the link. Until then `newside.quest/admin` can't send a sign-in code. Then sign in once: email login hasn't been tested end to end.
- **Fill in the dashboard's past:** `node scripts/backfill_daily_activity.js --apply --expect-db geode_prod` (dry run on 2026-12-29: 2,114 user-days).
- **App Store downloads on the dashboard:** needs the vendor number (see "Admin dashboard and tracking").
- **Privacy:** the owner chose to submit 1.3.6 with the policy and App Privacy answers unchanged. Neither mentions phone numbers or contacts; the answers also leave out photos, comments and usage data, and list the user ID as not linked.
- **Try by hand on a phone:** double tap on a feed photo, taking a daily photo from a locked card, and the unlock animation. The simulator couldn't check these.

## Later, when we grow (decided 2026-12-31)
The numbers to watch are on the dashboard's Costs tab.
- **Move photos to Cloudflare R2.** Not now: photos cost about $0.
  - **Build it** when photo downloads pass **70 GB in any 30 days** (about 390 monthly users), or before a campaign expected to add 300+ users.
  - **Switch it on** at **100 GB in 30 days**, or when photos cost more than $5 a month. It pays for itself from about 800 monthly users.
  - Design: a small Worker that fills R2 from Firebase on first request; the backend swaps the address in its replies, so saved links and old builds keep working. Delete from Firebase first, then R2. The owner adds the R2 subscription and the $5 Workers plan.
- **Redis (shared memory for several servers).** Not now: the quest list's 60-second copy lives in each server's own memory (`QUEST_LIST_COPY_MS` in `geoapp_backend/utils/questList.js`), which works the same with one or two servers, for free.
  - **Reconsider** when any two are true: five or more servers running steadily; shared data still causing over 30% of database work; or limits that must be exact across servers.
  - First choice then: Upstash, free up to 500k commands a month.

## Product / design
- **Vote screen layout redesign.** Layout mockups are in `docs/vote-mockups/`; pick a direction. Photos must stay 3:4.
- **Bigger UI redesign pass** across the feed, vote and quest screens. The current pass kept the existing look but made it cleaner.
- **Daily submissions have no thumbnail.** Quest photos get a 400 px one; a daily submission only has the full 1024 px file (`daily_submit` in `lib/uploadQueue.js` skips it, and `DailyPromptSubmission` has no `thumb_url`), so lists of daily photos download more than they need.
- **Watermark on downloaded photos.** The old logo overlay was removed because it rendered badly. A proper version could come back later.
- **Permissions and invite flow.** Make the app more friend-focused: get permissions at the right time and push users to invite and add friends.
- **Daily prompt 4-photo vote.** It was left unchanged; it needs a review.
- **Photo locations for a future map.** Locations are collected quietly, with no UI: one iOS prompt after ~7 days and ~10 photos (`lib/locationConsent.js`), then each upload stores `photo_location` privately on the photo. A map can be built on this data later.
- **Onboarding v3 (1.4.0): done, on `main` for TestFlight since 2026-12-30; not sent to the App Store.** Steps are listed in `lib/onboarding/steps.js`, screens in `components/onboarding/steps/`; test with `docs/NEW_USER_TESTING.md`. A new step also needs its `onb_*` events in the backend. Open items:
  - **Check on a phone** (the simulator can't): haptics, brightness going up and back down, video sound with the silent switch on, the camera, sending invites by SMS, Apple sign-in, the film's music going on over the login page, and the user's own music resuming after that.
  - **When 1.4.0 is live in the App Store** and most people have it, add `/invite/*` to the association files so invite links open the app. Steps: `sidequest-website/README.md`, "Later: let invite links open the app". Not earlier: older builds open those links on a missing screen.
  - **Privacy (owner's decision):** update the privacy policy and the App Store privacy answers for contacts before submitting 1.4.0. The app sends contacts' names and phone numbers, and the backend stores them encrypted.
  - **VoiceOver** reads the contacts sheet in the friends hub as one item, so its rows and buttons can't be reached one by one.

## Delete the old large profile photos: **2027-01-30, after 14:00 UTC**
The shrink ran on 2026-12-31. `scripts/shrink_profile_photos.js` in `geoapp_backend/` made 400 px copies and listed the originals in the collection `retiredprofilephotos`. In `geoapp_backend/`:
1. `node scripts/delete_retired_profile_photos.js` (dry run: prints how many are due).
2. `node scripts/delete_retired_profile_photos.js --apply --expect-db geode_prod`. It skips anything retired less than 30 days ago or still in use, and can be run again.
3. When a dry run says 0 are due and none are left waiting, remove both scripts, their test and the collection.

## Remove legacy compat: **2027-01-06**
- Follow step 4 of `geoapp_backend/docs/BACKEND_RELEASES.md`: count `[legacy-compat]` log lines in Cloud Run for the last 7 days. If old builds are near zero, remove it.
- What it covers: App Store 1.3.4 and 1.3.5 build 329, the pre-redesign builds.
  - 15 free votes an hour on `/global_duels`, `/global_duel`, `/vote_duel` and `/vote_duel_global`.
  - The `photo_attribution` profile field.
- Also remove then: the `/photo/watermark` route and `/friends/activity` (both kept only for old builds); the `items`/`remainingVotes` duel response keys; the `voteToken || token` fallbacks.

## Deploy checklist (backend → prod)
- **Deploy branch is now `redesign-v2`** (built on `redesign`): feed reactions/comments/owner, `/activity` + unread, comment edit/delete, reports + hiding reported content, suggestion fixes, `/healthz`. The v2 app (TestFlight 333+) needs it for the feed social data, Notifications, reports and comment edits.
- New indexes on deploy: PhotoReaction `{photo_id, createdAt}`, Report (partial unique on open reports). New field `UserProfile.activity_seen_at`.
- Run `scripts/make_all_pins_public.js --apply` against prod (privacy concept removed).
- Done: `scripts/backfill_thumbnails.js --apply` against prod (seen in the bucket on 2026-12-31).
- Check that prod has the unique `{created_by, client_upload_id}` index; the test DB doesn't.
- `/view_photos_by_pin` and `/ranked_quests` still return everything with no limits. Both screens are cache-first, but add pagination if quests grow large.
- `PATCH /update_user_profile/:uid` is now owner-only. Before, any signed-in user could edit any profile.
- **Set `VOTE_TOKEN_SECRET` in Secret Manager / Cloud Run env before deploying.** The server refuses to start in production without it.
- `make_all_pins_public.js` needs `--apply --expect-db geode_prod`. Keep the JSON file of changed pin ids it writes, so the change can be undone.
- Optionally drop the stale `voter_uid_1_winner_photo_id_1_loser_photo_id_1` index on PhotoDuelGlobal; Mongoose won't drop it.
- New indexes are built by Mongoose on startup; check they finish on prod.
- `/photo/watermark` is kept only for old app versions. Remove it once they're gone.
- `MAX_GLOBAL_VOTES_PER_HOUR` env var is no longer used. Remove it from Cloud Run.
- **Free votes** (10 a day, +5 an hour; rules in `geoapp_backend/utils/freeVotes.js`): deploy the backend before the app. New collection `freevotepools`; no migration, everyone starts with a full pool. 1.3.5 gets free votes too, but it sends no timezone, so its day starts at midnight US Eastern.
- Old app builds (no `X-Vote-Wallet` header) keep 15 free votes per hour through `utils/legacyCompat.js`, and get 429 `rate_limited` when they're used up. New builds get 402 `no_votes`.
- `make_all_pins_public.js` also resets `default_pin_private` on profiles; old builds still show that toggle.

## Friends feed: after its release
- Deploy the backend before the app build that uses it. New collection `feedviews` (unique `{uid, photo_id}`, 60-day TTL) and a new index DailyPromptSubmission `{uid, createdAt}`; Mongoose builds both on startup. No migration.
- Before tuning, see how many photos can be suggested: `node scripts/feed_pool_stats.js --expect-db geode_prod` (read-only, prints counts). All the numbers to tune are in `geoapp_backend/utils/feedConfig.js`.

## Daily quest photos in the feed (normal cards, 1st to 3rd place for everyone)
- Deploy the backend before the app build that uses it. No migration and no new index: comments and reactions on a daily photo use the submission's id and the daily quest's id, which publishing reuses.
- **Remove the 1.3.6 feed shape around 2027-01-12**, once no builds up to 336 are left: the `v3` flags in `geoapp_backend/utils/feed.js` and on `/feed` and `/feed/daily` (keep the `v3` side; `v=2` is what those builds send).
- **Keep `v=3` itself on `/feed`** until builds that send `v=4` (friends' last 3 days stay in place) have replaced the ones that send `v=3`. Only then remove the `v4` flags, keeping the `v4` side. `/feed/daily` still gets `v=3` from the newest build too.
- `v=3` also has the "all caught up" line. Below it come suggestions only, so watch how fast people run out: `node scripts/feed_pool_stats.js --expect-db geode_prod`.

## Tags in Notifications
- New index on deploy: PhotoComment `{mention_handle_norms, createdAt}`; Mongoose builds it on startup. No migration: tags made before the deploy show up too.
- A tag is a `comment` item with `mentioned: true` in `GET /activity`. Builds up to 336 ignore the field and show "commented".

## Admin dashboard and tracking
How it works: `geoapp_backend/docs/ADMIN_DASHBOARD.md`. To go live:
- Done 2026-12-29: backend settings and deploy, website secret and deploy, Email Routing on.
- Run `node scripts/backfill_daily_activity.js` (dry run), then with `--apply --expect-db geode_prod`, so the charts cover the time before tracking.
- App: sessions, the sign-in steps and the banned screen need the next app release.
- Downloads: add the four `ASC_*` settings. The vendor number is in App Store Connect under Payments and Financial Reports.
- Privacy policy and App Store privacy answers were left unchanged on purpose. Usage tracking is new; review both before the next submission.
- Consider turning off email/password sign-up in the Firebase console: the app doesn't offer it, and it makes new accounts free for someone who is banned.

## Old server versions: clean-up policy, waiting for the owner
It would permanently delete 357 of about 400 old versions. In `geoapp_backend/`, dry run first, then again with `--no-dry-run`:
`gcloud artifacts repositories set-cleanup-policies cloud-run-source-deploy --project=geoapp-fb --location=us-central1 --policy=scripts/artifact_cleanup_policy.json --dry-run`

## Photo storage rules
How it works: `geoapp_backend/docs/STORAGE_RULES.md`. Live since 2026-12-31, without an expiry date: only signed-in people can upload, and nobody can list or delete from outside.
- `images/` has been closed to signed-out people since 2026-12-31. If a photo doesn't load for anyone, run `node scripts/fix_stale_photo_links.js` (dry run first); see that doc.
- Later: Firebase App Check, once builds up to 1.4.0 are gone. The app doesn't have it, so turning it on now would stop all uploads.

## Website and domains
See `sidequest-website/README.md` for the setup.
- **Transfer the `newside.quest` registration from Porkbun to Cloudflare, once Cloudflare supports `.quest`.** Checked 2026-12-28: `extension_not_supported`. Even if support arrives, it can't move before 2027-02-26 (60-day lock on new domains). Recheck from `sidequest-website/`: `npx cf registrar registrations transfer-check --domains '[{"domain_name":"newside.quest"}]'`. DNS and hosting are already on Cloudflare, so only registration and renewal would move.
- **Shared SideQuest email as owner of the Cloudflare account.** The mailbox is `hq_sidequest@proton.me` (set up 2026-12-29). Add it to the SideQuest account as Super Administrator, confirm it can sign in, and only then consider removing anyone.
- **Privacy policy review.** The text moved unchanged from September 2025. It doesn't mention contacts or phone sign-in, which the app uses now. Update it before the next App Store submission.
- **`startside.quest`**: get control from Michael first. The live app depends on it, so it must stay online. Plan: `sidequest-website/DOMAIN_MIGRATION.md`.
- **Release the move to `newside.quest` with the next app update.** It's on the local `newside-domain` branch in both repos. Before the app release, check that `https://api.newside.quest/healthz/` and `https://newside.quest/.well-known/apple-app-site-association` work. Deploy the backend branch (redirects `startside.quest`'s `/`, `/support` and `/privacy` to the new site), then follow `docs/RELEASING.md`, including its next-version-only URL step.

## Small follow-ups found in QA
- The quest screen doesn't reload by itself when you come back online, or when a queued upload lands; pull-to-refresh works. Refetch on reconnect.
- A "+1 vote" pop-up for the challenge *sender* falls back to "Challenge completed" when the friend's profile can't be found. It should always say "@friend completed your challenge".
- The camera preview takes most of the screen, so on smaller phones the Join list needs a short scroll. Consider a smaller preview once a quest is being picked.
- Back from a photo opened from the feed should slide; check it on a device (it's restored after the photo appears).
- Volume-button shutter: check on a device at max and min volume, and that the volume is restored when you leave the camera.
- If real users still get the login reCAPTCHA after the `remote-notification` build ships: in Firebase console → Project settings → Cloud Messaging → Apple app config, make sure an **APNs Authentication Key (.p8)** for team `L54JWF8D54` is uploaded, not only a dev certificate. See `docs/AUTH_RECAPTCHA.md`.

## Housekeeping
- A backend agent printed the Firebase Auth project config, including the password-hash signer key, into its local session log while checking sign-in methods. Consider rotating that key.
- Already there before the redesign: the sparse unique index on PhotoChallenge `(created_by, client_upload_id)` still covers docs where `client_upload_id` is null. Consider a partial index.
- Requests made through `apiClient` have no network timeout.
