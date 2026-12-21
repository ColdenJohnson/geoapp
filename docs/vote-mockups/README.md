# Vote screen layout mockups

Exploration only, with no app code changed. The problem: 3:4 portrait photos get cropped in the current side-by-side `DuelDeck` split, and the screen feels flat, with no sense of reward.

Every concept keeps photos at their native **3:4 with no crop**. The screens are full screen (no tab bar or close button), use the existing dark palette (`#121212`, primary `#EB0A46`, text `#F6EFE8`), and use icons in place of text. A blurred, enlarged copy of each photo fills the background so the empty space around a 3:4 photo feels intentional instead of dead.

Each PNG is rendered at 3x. `-pm` is iPhone 15 Pro Max (430×932 pt). `-se` is iPhone SE (375×667 pt). `overview.png` puts all the Pro Max frames side by side.

The top bar is the same in every concept: **streak** (flame + count) · **quest chip** (flag + prompt) · **votes-left ring**. Elo is hidden until after the vote, which reduces bias and makes the reveal the payoff.

| # | File | Concept | Rationale |
|---|------|---------|-----------|
| 1 | `01-stacked-*.png` | **Stacked Fit** ⭐ | Top vs bottom, both photos whole and visible at once. Tap a photo or flick it up or down to pick. It's the simplest change from today's `DuelDeck`. The trade-off is that photos are medium-sized (≈285 pt wide on Pro Max, ≈217 pt on SE). |
| 2 | `02-card-stack-*.png` | **Card Stack** ⭐ | Stories-style sequence: A full width, then B (progress bar at top). Swipe the card right to pick it, or tap the A/B thumbnail. It gives the **largest photos** (≈380 pt wide) and feels the most like Tinder. The trade-off is two steps per vote and no simultaneous comparison except the thumbnails. |
| 3 | `03-side-peek-*.png` | **Side-by-side + Peek** | Keeps today's mental model, but both photos are shown whole (smaller). Press and hold one to zoom it to full width, then tap ✓ or release to go back. It's familiar and the peek is satisfying, but the idle photos are small (≈190 pt) and there's a lot of empty space. |
| 4 | `04-polaroid-toss-*.png` | **Polaroid Toss** | Two tilted "prints" overlap diagonally, so they're bigger than in Stacked. Tap the back card to bring it forward, and flick the front card up to pick it. It's the most playful and tactile option, but a corner of the back photo is hidden until you tap it. |
| 5 | `05-split-reveal-*.png` | **Split Reveal** | One edge-to-edge 3:4 frame with a before/after divider. Drag it past an edge to pick, and the thumbnails below show both photos whole. It's the closest to the current gesture, now with full-width photos, but you never see both big at the same moment. |
| 6 | `06-reveal-*.png` | **Post-vote Reveal** | Works after any layout above. The winner pops with a glow and confetti, the Elo delta (`↑14`) and new rating appear, the loser is tucked away greyed (`−14`), and the streak shows `+1`. Icon shortcuts go to the **quest** (pin) and **comments** (bubble + count). The center button auto-advances when its ring completes, and tapping it skips ahead. |

⭐ marks the recommended top 2. All six concepts also include an SE render.

## Notes / open questions
- The tab bar is hidden for full-screen immersion. If it has to stay, Stacked loses about 50 pt of photo height, and Card Stack absorbs that most easily.
- The photos are generated illustrated placeholders, not real user images.
- The reveal (6) pairs best with 1 or 2. It turns each vote into a small reward loop: streak, Elo, then next.
