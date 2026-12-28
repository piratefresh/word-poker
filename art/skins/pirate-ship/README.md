# Pirate ship

[STO-1337](https://linear.app/magnus-adhd-brain/issue/STO-1337/skin-pirate-ship) · Word Poker Native · Skins

Open [index.html](index.html) in a browser. It contains the model, both fonts, the game captures and stills for browsers without WebGL. The file works offline.

[Compare the original blockout and the updated skin](review/comparison.png) using the same final hand.

- Tap the chest or press **W** to play, pause or resume the win. Use the slider on desktop to inspect its timing.
- **R** switches orientation. **G** hides the game. Tap the table outside the chest or press Escape to leave full view.
- **Final word** shows WIND scoring 22. **Payout** shows how the current winner modal darkens the table. **Wild hand** shows the Vowel Magnet next to the player.
- The game controls are captured from the local Expo web build. Bets, words and payouts stay fixed while you review the background.
- The [portrait](review/portrait.mp4) and [landscape](review/landscape.mp4) clips each show the win with the hand, a cut to the actual payout and a second reveal with the UI hidden. Both are 12-second silent H.264 loops at 60 fps.

## Hand results

[Open Results](results.html) · [Compare the screens](review/results.png) · [Portrait clip](review/results-portrait.mp4) · [Landscape clip](review/results-landscape.mp4)

The app draws an opaque brown room and green felt after Continue. A table skin alone would disappear there. This standalone study replaces those two layers with a still render from [pirate-results.blend](pirate-results.blend). The scorecards, words and pots are captures from the same local game as the hand. The new controls under the map are a separate UI proposal for this preview.

- Choose **Final word**, tap **Submit Word**, then **Continue**. WIND wins both pots for $1,040, a net gain of $700. The chest stays open and the two arms hold the edges of the chart.
- Choose **XP panel** and tap **Continue** to see the [other outcome](review/results-portrait-loss.png). Playing IN instead gives Jay both pots. You finish third. The chest stays closed.
- **Show original** or **W** shows the current green felt and stock controls. The comparison matches scroll positions within the common range and aligns the two bottoms when reviewing the footer. The curved arrow replays the 1.14-second entrance. The slider scrubs through it. Reduced motion shows the settled screen immediately.
- The header stays pinned. The landscape preview opens 14 points down so all four cards fit. Scroll up to see the app’s original starting position. Card sizes and spacing are unchanged.

### Actions and feedback

[Jump to the buttons](review.html) · [Compare the two Pirate previews](review/hand-review.png) · [Portrait](review/results-portrait-review.png) · [Landscape](review/results-landscape-review.png)

- **Deal another** shows the captured next deal with carry stacks enabled. Your starting stack is 1,700 after WIND or 660 after IN. Choose **Sit out next hand** to watch the other seats play or **Deal me in** to undo the choice. Back and Main menu return to the table preview. The next hand is a still game capture over the live deck.
- Pick a coin to rate the hand. **Tell us more** opens the [tags and note](review/results-landscape-details.png). The five captions, six tags and 500-character limit come from the app. Selections and text survive rotating, comparing and closing the details. **Send** only previews the confirmation. No rating or note is saved or sent.
- At the end of the scroll, the local player's word remains visible beside or above the controls. Opening the letter in landscape moves the actions into one row to make room for both halves of the form. Reduced motion skips the coin lift and paper movement.
- The paper, stamp, quill and minted coins are in [pirate-letter.blend](pirate-letter.blend). Frame 1 frames the letter at 1104 × 606. Frames 2 and 3 use the two coin cameras with a square 180 × 180 render. The viewer stretches the centre of the paper while preserving the seal and feather. All labels and controls stay live.

The four [baked WebP backgrounds](results/) and three letter assets are separate from the gameplay GLB. Each background includes the 46-point header and the full original scroll area at 2× density. Use one per orientation and outcome. The viewer suspends the 3D table while reading results. The score entrance uses the game’s timing with captured layers, including the count-up, seat order and winning tiles. Both 14-second Results clips show the hand, rating, extra feedback, local confirmation and next deal.

## Motion

The painted swells roll twice in a 12-second tide. The rail, deck, camera and lantern stay fixed. The lid leads so the eye goes to the treasure before the two arms reach over the rail.

| Win time | Cue |
| --- | --- |
| 0–125 ms | The latch dips. |
| 125–500 ms | The lid opens, gold light blooms and the coins and emerald rise. |
| 167 ms and 333 ms | The port arm surfaces first, then starboard. The curls settle over the rail. |
| 1,417 ms | Hold the open chest and both curls. The sea continues. |

Reduced motion stops the tide and switches directly between the two poses. The viewer honours the OS preference and stops scheduling frames when hidden. The game would still need its skin selector, win signal, a background slot on Results and a decision about the timing of the dimmed payout modal. The clips hold the final hand long enough to see the reveal.

## Assets and checks

Edit [pirate-ship.blend](pirate-ship.blend). Choose the Portrait or Landscape scene. Frame 1 is idle, the win starts at 6 and frame 40 is the hold. Frame 289 repeats the water at frame 1. The water image is packed.

[The GLB](pirate-ship.glb) has two scenes with their own cameras. Use one at a time. Pair `TallTide` with `TallWin`, or `WideTide` with `WideWin`. The deck, trim and castings use baked lighting. The GLB adds the animated glow, contact shading and a softer shadow under the wide rail. Blender 5.4's GLB importer can collect both rigs in one scene. The authoring file keeps them separate.

[Measurements](review/measurements.json) cover the GLB, draw counts, text contrast and clearance. [Viewer tests](review/viewer-tests.json) give desktop browser timings. Phone frame rate and live app behaviour remain unverified.

- Tested at 390 × 844 and 844 × 390, at 2× pixel density. The captures cover preflop through river, Raise and Final word in Classic hands 262 and 371 and Wild hand 178. Payout is a deliberate full-screen overlay and is reviewed separately.
- Solid prop silhouettes are checked against the visible UI at alpha 96/255 or higher. Ambient light, soft shadows and the turn glow are excluded. Each orientation uses 24 tide starts and 86 poses per win.
- Contrast uses actual opaque Blinds glyphs over scene pixels. The additional box check uses the brightest background anywhere in the combined text bounds. Brightness variation uses the revision gallery's opponent rectangles and standard deviation of relative luminance at 25 points in the tide.
- The Results checks project the solid Blender props, compass, route and X against both captured outcomes. They include the full 14-point seat rise. The comparison at zero scroll is checked pixel by pixel against the Expo capture.
- Footer checks measure the control bounds, minimum 44-point targets and visibility at full preview size. They sample text contrast using the rendered labels and a second frame with those glyphs hidden. The viewer tests check both sitting-out outcomes, the note length limit, local confirmation and orientation changes.

## Rebuild

The offline viewer needs no build step. To test it from the checkout root after `pnpm install`, install the Playwright Chromium and WebKit browsers and run `node art/skins/pirate-ship/source/viewer-test.mjs`. To update the viewer after editing the source, run `node art/skins/pirate-ship/source/pack.mjs` with FFmpeg on your path. It can reuse the captures embedded in `index.html`.

For a full art rebuild, start from the included `pirate-ship.blend`. This build used Blender 5.4 Alpha. The working renders, UV data and screenshots use `.tmp/sto-1337`. Run the capture steps below first to measure the game layout. Back up hand edits before rebuilding. The results and letter commands regenerate their respective Blender files. The historical `source/build.py` script converted a separate earlier revision (`art/table-scene-revisions/pirate.blend`) into the working scene. That archive is optional and lives outside this package.

```powershell
$art = "art/skins/pirate-ship"
$src = "$art/source"
blender -b --factory-startup --disable-autoexec "$art/pirate-ship.blend" --python-exit-code 1 -P "$src/bake.py" -- deck 64
blender -b --factory-startup --disable-autoexec "$art/pirate-ship.blend" --python-exit-code 1 -P "$src/bake.py" -- props 256
blender -b --factory-startup --disable-autoexec "$art/pirate-ship.blend" --python-exit-code 1 -P "$src/export.py"
blender -b --factory-startup --disable-autoexec "$art/pirate-ship.blend" --python-exit-code 1 -P "$src/results.py" -- 100 72
blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P "$src/letter.py" -- 96
node "$src/pack.mjs"
node "$src/check.mjs"
node "$src/viewer-test.mjs"
node "$src/film.mjs"
```

Use `node "$src/film.mjs" results` to regenerate the two results clips and both comparison sheets. Packing can reuse the embedded game captures in an existing index and the three WebP files from the letter render. To refresh the captures or rebuild the test masks, export the Expo web client into the scratch folder first. The capture script intercepts its requests locally and uses a fictional guest.

```powershell
$env:CI = "1"
$env:EXPO_NO_TELEMETRY = "1"
$env:EXPO_NO_DOTENV = "1"
$env:EXPO_OFFLINE = "1"
$env:EXPO_PUBLIC_LOCAL_API = "1"
$env:EXPO_PUBLIC_AUTH_URL = "http://127.0.0.1:8137"
Push-Location apps/mobile
try {
  node ../../node_modules/expo/bin/cli export --platform web --output-dir ../../.tmp/sto-1337/expo --max-workers 4
} finally {
  Pop-Location
}
node art/skins/pirate-ship/source/capture.mjs
node art/skins/pirate-ship/source/capture.mjs --second
node art/skins/pirate-ship/source/capture.mjs --wild
node art/skins/pirate-ship/source/capture.mjs --results
node art/skins/pirate-ship/source/capture.mjs --loss
node art/skins/pirate-ship/source/capture.mjs --sit
node art/skins/pirate-ship/source/capture.mjs --sit --loss
```
