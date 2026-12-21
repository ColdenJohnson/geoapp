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
- Run `scripts/backfill_thumbnails.js --apply` against prod (adds `thumb_url` to existing photos).
- Set `VOTE_TOKEN_SECRET` in Secret Manager / Cloud Run env.
- New indexes are built by Mongoose on startup; check they finish on prod.
- `/photo/watermark` is kept only for old app versions. Remove it once they're gone.
- Before an App Store publish, switch `geoapp/.env.local` back to prod (see CLAUDE.md).
