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
- **Quest photos are camera only, never from the photo library.** That's the spirit of the app. The profile photo is the only exception.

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
- Native modules may be added when a feature needs one. Use `npx expo install` so the version matches the Expo SDK, prefer Expo's own modules, commit the
  `ios/` changes (`pod install`, Info.plist) and mock the module in `jest.setup.js`. Everyone then needs a new dev build. Fonts load at startup, fall back to system if missing.
- Simulator: iPhone 16 Pro `5384FFF6-F3BD-47FD-99A0-9871BD72C379`, shared between agents (see the lock rule in your brief).


## Primitives & tokens API (phase 1, what to import)

Always get colors via `const colors = usePalette()` (`@/hooks/usePalette`); never hard-code colors, radii, fonts.

### Tokens (`theme/`)
- **Palette keys** (dark default, light equal): `canvas` (screen bg), `surface` (cards), `surfaceRaised` (tiles inside a card, pressed
  rows), `chip` (round icon buttons, secondary pills, chips), `text`, `textMuted`, `divider`, `accent` / `accentPressed` /
  `accentTextOn`, `overlay` (wash over media), `scrim` (behind modals), `blurTint`, `success`, `warning`, `danger`, `scheme`.
  Legacy aliases still work (`primary`=accent, `bg`=canvas, `border`/`barBorder`=divider, `primaryTextOn`) but note legacy
  screens used `surface` as the *page* background; in v2 the page is `canvas` and `surface` is a card on it. Migrate when you touch a screen.
- **`theme/tokens.js`**: `radii.card` 28, `radii.media` 20, `radii.group` 24, `radii.full` (pills/round; the old `radii.pill` is 20, do not use);
  `space.s1..s16` (4, 8, 12, 16, 20, 24, 32, 40, 48, 64; use these, old `spacing` is legacy); `sizes.iconButton` 44 / `iconButtonLg` 52;
  `shadows.float` (only for floating things; cards have no shadow).
- **`theme/typography.js`**: `type.displayXL` (40, profile name), `displayL` (32, screen titles), `displayM` (24, card titles/prompts), `title` (19),
  `body`, `bodyStrong`, `meta` (13, pair with `textMuted`), `label` (15, buttons/chips). Spread and add a color:
  `<Text style={[type.displayL, { color: colors.text }]}>`. Display presets use **Nunito** (see below); do not add `fontWeight` to them.

### Display font: Nunito (700/800/900)
`@expo-google-fonts/nunito`, loaded in `app/_layout.jsx` with a 1.5s cap (falls back to system). Rounded terminals and friendly proportions
close to Frenzy's titles, true heavy weights for big names, good numerals; Fredoka read too toy-like and Quicksand too light at 40pt.
Titles and display numbers only; body/meta/buttons stay on the system font.

### Haptics (`lib/haptics.js`)
`tap()` selection (default for presses/toggles/tabs), `press()` impact light, `primary()` impact medium (shutter, vote commit, send),
`success()` notification success (big positive moments only). Calls within 120ms of each other are dropped, so never worry about doubles.
The primitives already fire the right haptic: **don't add your own on top**. Imperative moments (vote committed, upload landed) call it directly.
For a timed sequence or a continuous buzz (the onboarding video), use `react-native-haptic-feedback`: one `triggerPattern([{ time, type, duration, intensity, sharpness }])`
call (times in ms, `type` 'transient' | 'continuous') plays the whole sequence with Core Haptics, and `stop()` cancels it. It ignores the 120ms limit above. iOS plays no haptics on the simulator.

### Components (`components/ui/`)
- **`PressableScale`**: Pressable with spring scale (0.96). Props: `haptic` ('tap' default | 'press' | 'primary' | 'success' | null), `scaleTo`, everything
  else is Pressable. Use it for anything tappable that isn't already a primitive. Never delays `onPress`.
- **`IconButton`**: round chip-grey. `name` (SF symbol) or children, `size` 'md'(44)|'lg'(52), `variant` 'chip'|'accent', `unread`, `accessibilityLabel` (always pass one).
- **`PillButton`**: `label`, `variant` 'primary'(accent)|'secondary'|'ghost', `size` 'md'(52)|'sm'(40), `icon`, `loading`, `disabled`. Primary fires `primary()` haptic.
- **`Card`** (also `Surface`): `radius` 'card'|'media'|'group'|'full', `tone` 'surface'|'raised'|'chip', `flush` 'top'|'bottom'|'both'|'none', `padded`.
- **`GroupedList` + `ListRow`** (named exports from `GroupedList.jsx`): rows are direct children. `ListRow`: `icon`, `label`, `value`, `onPress` (adds chevron + tap), `chevron`, `right` (e.g. Switch), `destructive`.
- **`Chip`**: `label`, `icon`, `selected` (accent), `onPress`, `size` 'md'|'sm'.
- **`UnreadDot`**: `size`, `ringColor`. Place it yourself (absolute) or inline.
- **`ScreenHeader`**: `title` (display font, text color), `subtitle`, `onBack` or `back` (router back-or-home), `right` (IconButtons), `safeArea` (adds top inset). No `title` gives just the button row.
- **`BlurPill`**: expo-blur pill container (`intensity`, `radius`, `tint`). Used by the tab bar; use for on-photo reaction pills.

### Navigation shell
- `components/ui/FloatingTabBar.jsx` is the `tabBar` of `app/(tabs)/_layout.jsx`: pill with Quests, Vote, Friends, Profile (SF symbols, filled + raised highlight when active)
  and a separate round accent camera button that navigates to the `quick_capture` tab route (bar hides while it's focused, as before).
  testIDs: `tab-<route>` (e.g. `tab-active_challenges`, `tab-quick_capture`); a11y labels are the tab titles and "Quick capture"; dots: `friends-tab-dot`, `profile-tab-dot`.
- The bar **overlays content** and takes no layout space. **Pad scrollables:** `const inset = useTabBarInset()` from `components/ui/tabBarMetrics`
  and use `paddingBottom: inset + 16`. (`useBottomTabOverflow()` still exists for legacy screens and returns the same overflow above the safe-area inset.)
- **Profile unread dot:** `import { setProfileUnread } from '@/lib/tabBadges'` and call `setProfileUnread(true/false)` from the activity work. Default false.
- The app always opens on Quests (`(tabs)/index` redirects to `active_challenges`, which is also the tabs' initial route).
