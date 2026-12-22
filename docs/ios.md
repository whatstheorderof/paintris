# iPhone and iPad app (Paint Pour)

On the App Store the game is called **Paint Pour**, to steer clear of
"-tris" names. The website still says Paintris. `lib/brand.ts` picks the
name the player sees.

The app runs on iPhone and iPad from one App Store listing. It is the same game, built as a static site and wrapped in a
native shell with [Capacitor](https://capacitorjs.com) 9. The game files ship
inside the app, so it plays offline and never loads from the website.

## What you need

- A Mac with **Xcode 27** or newer (Capacitor 9's minimum).
- **Node 24** or newer.
- An Apple Developer Program membership, only for running on a real phone
  and submitting. The simulator works without one.

## Build and run

```bash
npm install
npm run ios:sync    # static build into out/, then copy it into the Xcode project
npm run ios:open    # opens ios/App/App.xcodeproj in Xcode
```

In Xcode, pick an iPhone simulator and press Run. Run `npm run ios:sync`
again after every change to the game.

## How it differs from the website

`PAINTRIS_NATIVE=1` (set by `build:native`) turns on everything app-only.
The Vercel build doesn't set it, so the website is unchanged.

| | |
| --- | --- |
| `next.config.mjs` | static export into `out/` |
| `app/layout.tsx` | adds `class="native"`, runs edge to edge under the notch, leaves out Vercel Analytics |
| `app/native.css` | the whole iPhone look: full-screen menus, tiles, the score bar with pause at the top right, system rounded type (Bagel Fat One for the wordmark), safe areas, no page bounce or text selection |
| `components/Onboarding.tsx` | three first-launch screens, shown once |
| `components/useBoardGestures.ts` | drag to move, tap to turn, drag down to lower, flick down to drop, swipe up to hold. The on-screen buttons are an option in Settings and the pause menu |
| `lib/haptics.ts` | taps you can feel (`@capacitor/haptics`), with a switch next to the buttons option. The Simulator can't play them, so check on a real phone |
| `components/NativeShell.tsx` | ambient audio session, opens outside links in Safari |
| `capacitor.config.ts` | bundle id `dev.zaney.paintpour`, app name Paint Pour, dark background |

Native project settings, all in `ios/App/`:

- iPhone and iPad (`TARGETED_DEVICE_FAMILY = "1,2"`). iPhone is portrait only,
  iPad turns all four ways. Status bar hidden.
- `UIRequiresFullScreen` is left out on purpose: Apple has deprecated it, and
  the layout copes with any window size in Split View and Stage Manager.
- Audio session is **ambient**: the game plays over the player's own music
  and follows the silent switch. Change `.ambient` to `.playback` in
  `AppDelegate.swift` if the sound should ignore the silent switch.
- `PrivacyInfo.xcprivacy` declares no tracking and no collected data.
- `ITSAppUsesNonExemptEncryption = NO`, so uploads skip the export
  compliance question.

## iPad layout

The iPad block at the end of `app/native.css` applies to any window wider than
640px; narrower ones (Split View) get the iPhone layout. The board stands full
height in the middle, score and hold on its left, pause and next on its right,
and the optional buttons sit in the bottom corners. Gestures work anywhere on
the screen, including beside the board.

`isIPad()` in `lib/brand.ts` covers wording and hides the Haptics switch, since
no iPad can play them. With a keyboard, Escape pauses rather than ending the run.

## The full-game purchase

Classic and Zen are free in the app. One non-consumable purchase,
`dev.zaney.paintpour.full`, unlocks the rest. The website is always full.

- `lib/store.ts` lists what is free (`FREE`) and holds the web side.
- `ios/App/App/StorePlugin.swift` talks to the App Store through StoreKit 2.
- `components/Paywall.tsx` is the unlock screen. The price comes from the App Store.

**Test mode.** A Debug build that can't find the product shows a pretend
purchase at £3.99 that charges nothing. Settings then has Reset test purchase.
It is compiled out of Release builds. Once the product exists in App Store
Connect, Debug builds use Apple's sandbox instead.

## Icon and launch screen

The sources are `assets/ios/icon.svg` (full-bleed 1024 × 1024, no
transparency, since iOS rounds the corners itself) and
`assets/ios/splash-mark.svg`. The rendered PNGs are already in
`ios/App/App/Assets.xcassets`. To change them, edit the SVGs, re-render to
`assets/ios/icon-1024.png` and `assets/ios/splash-2732.png`, and copy them
over the files in `AppIcon.appiconset` and `Splash.imageset`.

## Screenshots

```bash
npm run build:native
npx playwright install chromium   # first time only
npm run ios:shots
```

This writes five screenshots for each of the 6.9", 6.5" and 6.3" iPhone sizes and
for the 13" iPad, upright and landscape, to `assets/ios/screenshots/` (not committed). Play is random, so re-run until
the boards look good. Add `-- --only ipad` to shoot just those sizes.

## Releasing an update

1. Bump `MARKETING_VERSION` (for example 1.0 to 1.1) and
   `CURRENT_PROJECT_VERSION` (any higher number) in Xcode, under the App
   target's General tab.
2. `npm run ios:sync`.
3. In Xcode, Product → Archive, then Distribute App → App Store Connect.
