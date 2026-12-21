# Open items

Things deferred during the redesign. Add new items as they come up.

## Product / design
- **Vote screen layout redesign.** Layout mockups are in `docs/vote-mockups/`; pick a direction. Photos must stay 3:4.
- **Bigger UI redesign pass** across the feed, vote and quest screens. The current pass kept the existing look but made it cleaner.
- **Watermark on downloaded photos.** The old logo overlay was removed because it rendered badly. A proper version could come back later.
- **Permissions and invite flow.** Make the app more friend-focused: get permissions at the right time and push users to invite and add friends.
- **Daily prompt 4-photo vote.** It was left unchanged; it needs a review.

## Deploy checklist (backend → prod)
- Run `scripts/make_all_pins_public.js --apply` against prod (privacy concept removed).
- Run `scripts/backfill_thumbnails.js --apply` against prod (adds `thumb_url` to existing photos). It needs credentials with write access to the `geoapp-fb` bucket.
- Check that prod has the unique `{created_by, client_upload_id}` index; the test DB doesn't.
- `/view_photos_by_pin` and `/ranked_quests` still return everything with no limits. Both screens are cache-first, but add pagination if quests grow large.
- `PATCH /update_user_profile/:uid` is now owner-only. Before, any signed-in user could edit any profile.
- Set `VOTE_TOKEN_SECRET` in Secret Manager / Cloud Run env.
- New indexes are built by Mongoose on startup; check they finish on prod.
- `/photo/watermark` is kept only for old app versions. Remove it once they're gone.
- `MAX_GLOBAL_VOTES_PER_HOUR` env var is no longer used. Remove it from Cloud Run.
- Old app versions now get 402 (not 429) when out of votes. They show their locked state from `remainingVotes:0`.

## Housekeeping
- Delete the QA Firebase accounts `voter@bevotes.example.test` and `sender@bevotes.example.test`, and their data in the test DB.
- A backend agent printed the Firebase Auth project config, including the password-hash signer key, into its local session log while checking sign-in methods. Consider rotating that key.
- Already there before the redesign: the sparse unique index on PhotoChallenge `(created_by, client_upload_id)` still covers docs where `client_upload_id` is null. Consider a partial index.
- Requests made through `apiClient` have no network timeout.
- Before an App Store publish, switch `geoapp/.env.local` back to prod (see CLAUDE.md).
