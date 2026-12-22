# Brand assets

These are the chosen brand assets (December 2026): the lantern icon and the App Store product-page header.

| File | What it is |
|---|---|
| `app-icon.svg` | Source for the app icon: an off-white lantern with a brand-red flame on a charcoal gradient. |
| `app-icon-1024.png` | The 1024×1024 RGB render, with no alpha channel. It is the same file as `assets/images/icon.png` and the iOS `AppIcon.appiconset` image. |
| `app-store-header.svg` | Source for the App Store Header asset ("Brand Mark": the lantern plus the "SideQuest / FOR THE PLOT" wordmark). |
| `app-store-header-3840x1646.png` | The upload-ready Header asset: 3840×1646 (21:9), PNG, no alpha. |
| `app-store-brand-mark.svg` | The same brand mark (lantern, "SideQuest", "FOR THE PLOT") centered on a 3:2 canvas, without the tagline sentence. |
| `app-store-brand-mark-3840x2560.png` | **The file to upload for both Header and Search Results** (3840×2560, PNG, no alpha). Apple's Search Results slot accepts only 5244×2950, 3840×2560 or 1920×1280, so the 3840×1646 file is refused there. |

**Where the header goes:** App Store Connect → iOS App version → Product Page Information → **Header and Search Results** tab → **Header**. Apple's spec is at https://developer.apple.com/help/app-store-connect/reference/app-information/creative-assets-specifications

**Re-rendering:**
- `rsvg-convert -w 1024 -h 1024 app-icon.svg | python3 -c "from PIL import Image;import sys;Image.open(sys.stdin.buffer).convert('RGB').save('app-icon-1024.png')"`. App Store icons can't have an alpha channel.
- The header SVG uses Nunito Black. Point fontconfig at `node_modules/@expo-google-fonts/nunito/` first; otherwise the text renders in a fallback font.

The splash logo is the same lantern with the background removed, in `assets/images/splash-icon.png` and `ios/SideQuest/Images.xcassets/SplashScreenLogo.imageset`.

All the other concepts that were explored are on the user's Desktop, in `SideQuest Logos/` and `SideQuest App Store Assets/`.
