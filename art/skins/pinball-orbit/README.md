# Pinball Orbit

[Watch the nine moves](review/actions.mp4) · [Replay a move](index.html) · [Play a practice hand](practice.html) · [Portrait clip](review/portrait.mp4) · [Landscape clip](review/landscape.mp4) · [Blender](pinball-orbit.blend) · [Runtime model](pinball-orbit.glb)

In Word Poker, choose **Play Solo → Offline → Pinball Orbit** and deal. Enable 3D tables in the picker if needed. Both Normal and Wild work. The picker remembers the selection on this device, and the mechanical sounds follow the Solo sound switch. The table has no effect on the tiles, betting clock, payouts or online rooms.

<img src="review/portrait.gif" alt="The gold and blue bumpers light up as the ball travels around the table and returns to the left flipper." width="270">

In [practice.html](practice.html), use **Call** or **Check** until the river. Tap **W I N D** in order, call the last bet and submit. The seeded first hand scores 22 and wins the 1,040-chip pot. The file includes the Expo offline game and a local player fixture. Open it directly in a modern browser with no server or sign-in. Reload to restart the same deal.

## At the table

- **Tap the chrome ball** on the left flipper for a 2.3-second run. It banks off the gold bumper, crosses the top rail, hits blue, drops through the scoop and pops back out on the left. Each bumper springs back with a flash. Tap either one to light it on its own.
- Tap the star, spin the moons by touching the planet, or try either flipper. The left one tosses the ball up its lane. These touches never place a bet, spend chips or change the turn.
- Your confirmed play takes priority over a toy tap. Only an all-in gets the full run during betting. Opening the slider, canceling an all-in, folding or waiting for another player leaves the ball alone. The cabinet rests between events.
- The right side tucks away from the slider. If the parked planet and right flipper would still crowd the controls, they disappear until the slider closes. Prop taps stop during a wager, power choice, submission and payout.
- Each new street lights one more arrow on both flippers. Even when a call closes the street, the cabinet can play the call and the street change together.
- A local win sweeps the lamps once and leaves the score lit. Continue works immediately. Reduced motion skips the moving parts and goes straight to the lit pose on a win. If 3D is unavailable, matching stills cover play, Raise and the win.

The [inspector](index.html) uses captured game controls and the same model and motion code as the app. Open the arrow on the gold button to choose a replay. Press **Space** to repeat it. The stage selector on the left shows the controls for each part of a hand, including the open Raise slider.

| Replay | What to look for | Blender frames |
| --- | --- | ---: |
| [Launch ball](index.html#run) · **B** | One full circuit from the left flipper and back | 501–637 |
| [Gold bumper](index.html#gold) · **G** | Gold cap recoils and glows | 681–703 |
| [Blue bumper](index.html#blue) · **I** | Blue cap recoils and glows | 711–733 |
| [Check](index.html#check) · **1** | Right flipper kicks once | 85–105 |
| [Call](index.html#call) · **2** | Left flipper gives the ball a short hop | 251–286 |
| [Bet](index.html#bet) · **3** | Ball rebounds from the star | 391–431 |
| [Raise](index.html#raise) · **4** | Ball banks off gold and the star, then rolls down the guide | 441–493 |
| [All-in](index.html#all-in) · **5** | Coil winds up, both bumpers fire and the ball completes a full circuit | 501–637 |
| [Flop](index.html#flop) | Three targets light in order below the star | 1–25 |
| [Turn](index.html#turn) | Planet tips and the moons swing around | 25–49 |
| [River](index.html#river) | Star turns one notch and springs back into place | 49–73 |
| [Win](index.html#win) · **W** | Both flippers fire and the full cabinet lights up | 151–235 |

Use **A** and **D** for the flippers, **← / →** for stages, **R** to rotate, **U** to hide the game UI, **M** for reduced motion, **S** for sound and **F** for focus.

Compare [portrait play](review/portrait.png) and [portrait win](review/portrait-win.png), or [landscape play](review/landscape.png) and [landscape win](review/landscape-win.png). The clips are rendered at 60 fps for review. That rate is independent of device performance.

## Art and checks

Both Blender scenes use the same 60 fps timeline. The slider poses are at frames 241–242. The planet tap plays frames 301–346 and the star tap plays 351–377. The app adjusts the top rail around the player badges and keeps the gold and blue hits aligned with their sockets when the table resizes.

The unlit GLB is 2,861,872 bytes with 39,034 unique triangles and 20 draw calls per layout. Both cameras share 2048² and 1024² atlases.

| Layout | Rendered triangles | Minimum play gap | Minimum Raise gap | Minimum Blinds contrast |
| --- | ---: | ---: | ---: | ---: |
| 390 × 844 | 28,746 | 5.1 pt | 8.25 pt | 9.47∶1 |
| 844 × 390 | 28,738 | 5 pt | 6.5 pt | 10.39∶1 |

[Measurements](review/measurements.json) compare the solid props against 23 captured game views per orientation at 2×. They exclude the background, shadows and glows. The checks also verify the three new touch targets and contact with each bumper. Contrast samples the Blinds text on 389 frames per layout across street changes, bets, raises, all-ins and wins. [Practice checks](review/practice.json) exercise 22 scenarios on the local web export. The Android emulator covers input and rotation. Frame rate on a physical phone remains unverified.

## Rebuild

Run from the repo root with workspace dependencies, Playwright Chromium, FFmpeg and Blender on the path. The source reuses Regular’s mesh helpers, UI masks, local game launcher and fonts, plus Hologram Table’s GLB writer. The build was tested with Blender 5.4 alpha. The first group regenerates the model and mobile assets. To keep manual edits to the packed Blender file, open that file in background mode and run only `export.py` in Blender.

```powershell
$src = "art/skins/pinball-orbit/source"
node "$src/paint.mjs"
blender --background --factory-startup --disable-autoexec --python-exit-code 1 -P "$src/build.py" -P "$src/export.py"
node "$src/icon.mjs"
node "$src/backglass.mjs"
node "$src/foley.mjs"
node "$src/check.mjs"
```

The game test captures betting states and the live score for the inspector. Build with local environment files disabled and package only the local review copies.

```powershell
$env:EXPO_NO_DOTENV = "1"
$env:EXPO_OFFLINE = "1"
$env:EXPO_NO_TELEMETRY = "1"
pnpm --filter @wordpoker/mobile exec expo export --platform web --output-dir .expo/pinball-web --max-workers 3
node "$src/play-test.mjs"
node "$src/pack.mjs"
node "$src/practice.mjs"
node "$src/film.mjs"
```
