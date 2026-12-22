# SideQuest design v2: "quiet canvas, loud touch"

The single source of truth for the Dec 2026 redesign. Every agent reads this first.
Reference app: Frenzy (screenshots described below). Imitate its *restraint and shapes*, not its mess.

## Philosophy
- **Clean, utility-first, very few words.** Icons when they explain themselves; one word on buttons when they don't.
  Cut copy aggressively, but never at the cost of usability (unclear icon → keep a short label).
- **Tactile.** Everything you can touch responds: a spring scale on press (≈0.96, fast spring, never delays the action),
  a little *pop* when you react. No confetti, no long celebratory animations; nothing that slows you down.
- **Haptics, not overdone.** Light `selection` tick on ordinary presses/toggles/tab switches. `impact Medium` on main actions
  (shutter, vote commit, send). `notification Success` only for big positive moments (quest upload landed, vote reward, challenge completed).
  Never stack several haptics for one gesture.
- **Accent used sparingly.** Brand red `#EB0A46` (may be nudged slightly per mode for contrast, not changed in character).
  It appears on: the one primary action of each screen, the camera button, active/selected states, unread dots/badges.
  NOT on titles, borders, every icon, card outlines. Titles are text-colored.
- **One primary action per screen**, obvious and in thumb reach:
  - Quests tab → open a quest / shoot (global camera button)
  - Quest page → shoot this quest; once you've posted → **Challenge a friend** (there is no "shoot again")
  - Friends feed → react / comment
  - Vote → one swipe to pick
  - Profile → activity / challenge
  - After upload → vote (`/vote_now`), then the quest with Challenge a friend

## Modes
- **Dark is the default** (`DEFAULT_THEME_PREFERENCE = 'dark'`), light must be equally polished. Follow the saved preference toggle as today.
- Dark: near-black canvas (`~#0E0E0F`), raised surfaces a step lighter (`~#1A1A1C`, `~#242426`), text off-white, muted text grey.
- Light: warm grey canvas (`~#EFEEEA` like Frenzy), raised surfaces off-white (`~#FAFAF8`), chips/icon buttons a warm mid grey (`~#E2E1DA`).
- No hairline borders on cards; separate by surface color. Thin dividers only inside grouped lists.

## Shape language (from Frenzy)
- Big soft cards: radius ~28 for sheets/feed cards/sections; ~20 for inner media; grouped list containers ~24 with rows separated by inset dividers.
- **Mix rounded and flush on purpose**: a card may round its top and sit flush to an edge; feed photos sit inset with a very light frame.
- Pills for text buttons (fully round). Round icon buttons (44–52pt) in the chip grey for secondary actions (back, settings, edit, more).
- Generous padding (16–20 horizontal), consistent 8pt rhythm.

## Type
- A rounded display font for **titles/display numbers only** (big names, screen titles, prompts). System font for everything else.
- Titles: large and short (e.g. profile name ~40pt). Body 15–17. Meta 13 muted.

## Navigation
- **Floating, blurred pill tab bar** with 4 icon-only tabs (Quests · Vote · Friends · Profile) on the left/center, and a
  **separate round red camera button** on the right (like Frenzy's ✦ button). Blur (expo-blur) behind both; content scrolls under.
- The camera button always does the same thing everywhere (opens quick capture: join a quest or create one). It never changes
  meaning per screen.
- App always opens on **Quests**.
- Unread dot (accent) on Profile when there's new activity / friend requests.
- **Camera only, no photo library, anywhere.** That's the spirit of the app.

## Friends feed (close imitation of Frenzy, slightly more compact, text stays readable)
- Card: one-line header (avatar · name · quest chip · time · •••), photo **inset** with a light frame (small horizontal margin,
  no extra vertical space), rounded ~20.
- **Reactions as small blurred emoji pills on the photo's bottom edge** (e.g. 🦆 4 · ❤️ 1). Tap the pill row (or long-press the
  photo) → full reaction picker. **Double-tap the photo = 🦆 duck** with a pop + light haptic. Reaction set stays
  `['🔥','❤️','😂','😮','😋','🦆','🫠','💀','🏆']`. (If on-photo pills don't read well, fallback is a row under the photo.)
- **Inline comments**: show the top 2, then "N more comments" (opens the photo). A compact comment input (own avatar + "comment")
  under the photo. Comments/reactions work on friend AND global cards.
- One photo card should fit on one screen with its text.

## Quest page
- Remove the big bottom "Upload photo" bar. Header card with the prompt (display font). The quest's own shoot action lives in the
  header card (round accent button with camera icon) and stays in reach as a small floating button once you scroll. This is a
  quest-specific action and is visually distinct from / independent of the global camera button.
- After you've posted to the quest, the primary action becomes **Challenge a friend**.
- Secondary actions (save, share) are small round icon buttons in the header. Photo grid below.

## Vote: "Split Reveal" (docs/vote-mockups/05-split-reveal-*.png)
- Two photos side by side, split by a vertical divider with a round ‹ › handle in the middle.
- **One swipe votes**: drag the divider (or swipe anywhere) toward one side → the photo you're pushing toward shrinks, the other
  grows; past a threshold it commits a vote for the growing photo (spring snap + medium haptic), else springs back.
  Effortless: a short flick should be enough (use velocity too).
- Two thumbnails under the split show each photo whole (tap a thumb → full photo preview). Selected/leading thumb gets the accent ring.
- **Prompts must be visible for each photo and handle any length**: same quest → one centered prompt chip at the top;
  different quests → each half shows its own prompt (wraps to 2–3 lines, then truncates; tap to read in full), A/B labels.
- Top bar: balance chip (left), compact progress/streak (right). Same behavior/data as today (wallet, tokens, post-upload flow).
- Applies to the Vote tab and `/vote_now` (shared deck), keeping the no-close behavior of `/vote_now`.

## Profile (own)
- Frenzy-style header: big avatar + big name (display font) + handle; small round **edit** and **settings** buttons; bell icon
  (with unread dot) → full activity screen.
- Order: header → 2–3 small stats under the name → **friend requests row** (count, chevron) → **activity summary** (latest few
  items) → your gallery sorted by top votes (exactly as a friend sees it).
- Achievements: same achievements, redrawn: one compact row of clean monochrome badges (accent only when earned) → clean grid sheet.
- Activity (new): friend requests, reactions and comments on your photos, challenges received, challenges completed by friends.
  In-app only (no new push types for now).

## Edit profile
- Frenzy-style: avatar at top with a small edit badge, then rounded grouped rows (Name, Username, Bio, Hide gallery …), each row
  opens a small focused editor. Same fields as today.

## Everything else
Restyle to match: camera & join UI, upload/enter message, daily prompt screens, friends hub, user profiles, view photo, quest
pickers/sheets, toasts, update prompt, login/sign-up (restyle only; onboarding flow itself is a separate project).

## Engineering rules
- Branch: `redesign-v2` in both repos. One commit (or a few) per area so areas can be rolled back independently.
- Keep behavior, data flow, testIDs and tests working; update tests when markup changes. `npx jest` and `npx expo lint` must pass.
- Use the shared primitives in `components/ui/` + tokens in `theme/` — never hard-code colors, radii or fonts in screens.
- No new native dependencies (a JS-only font package via expo-font is fine). Fonts load at startup, fall back to system if missing.
- Simulator: iPhone 16 Pro `5384FFF6-F3BD-47FD-99A0-9871BD72C379`, shared between agents (see the lock rule in your brief).
