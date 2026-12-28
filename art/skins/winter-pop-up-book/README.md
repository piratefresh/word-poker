# Winter pop-up book

[Play the hand](index.html) · [Open Results](results.html) · [Jump to the review](review.html) · [STO-1338](https://linear.app/magnus-adhd-brain/issue/STO-1338/skin-winter-pop-up-book)

Open **index.html** directly in a browser. That file travels on its own. It includes the scene, Three.js, game captures, fonts, licenses and stills. The two shortcut files expect it beside them.

| Phone | Hand and clean replay · 19 s | Results and review · 16 s |
| --- | --- | --- |
| 390 × 844 | [Portrait MP4](review/portrait.mp4) | [Portrait MP4](review/results-portrait.mp4) |
| 844 × 390 | [Landscape MP4](review/landscape.mp4) | [Landscape MP4](review/results-landscape.mp4) |

The silent clips run at 60 fps, at twice the sizes above. Each hand clip plays the full sequence with game controls, then shows the paper mechanism on its own. The Results clips follow the win through payout, scoring, a four-ornament review, a note and the next deal.

[Compare with the winter study](review/comparison.png) · [All five stages](review/streets.png) · [Both outcomes](review/results.png) · [Actions and postcard](review/hand-review.png)

## Try it

- The book opens on the win. **Play hand** starts on bare hills. Tap the tree or the gold star button to see just the win. Use the screen picker for Raise, Wild, payout or either outcome. The eye hides the game. Full view fills the available space.
- On the final word, tap **Submit Word**, then **Continue**. The capture of WIND wins $700 net. The XP panel leads to the other hand, where IN loses to Jay. The four scorecards use the original game geometry. Landscape opens 14 pt down so the bottom card fits beneath the pinned header. **Show original** lets you compare.
- Scroll down or choose **Review**. Rate with the ornaments, open **Tell us more**, toggle any of the six tags or write up to 500 characters. **Send** only shows a thank-you locally. No feedback is transmitted or saved.
- **Deal another** shows the captured next hand with the corresponding balance. **Sit out next hand** changes that button to **Watch next hand**. Back and Main menu return to the river in this study.
- On a keyboard use Space for playback, W for the win, G for the game overlay, R to rotate and Escape to leave full view. The desktop slider scrubs the sequence.
- System reduced motion takes priority. You can also turn it on in the viewer. Step through the finished folds and light the tree instantly. Snow stands still. Cards, paper and feedback controls settle immediately. Without WebGL, the viewer uses baked poses.

This is an offline art study. The table and scorecards use local four-player Expo captures. The street controls, scoring presentation, next-hand choices and postcard are interactive. The viewer runs no game engine, account, wallet or network service. No app screens or live rooms were changed.

## What moves

The pine page, camera, moon, nameplate backdrop and binding stay fixed. The snowbanks leave room for the betting controls. The viewer pauses between folds for reading. The 60 fps Blender timeline puts the settled poses at frames **1, 39, 78, 117 and 219**.

| Piece | Role | Start | Duration | Motion and overlap |
| --- | --- | --- | --- | --- |
| Five firs | Support | Flop at 1.05 s, staggered by 0–133 ms | 500 ms each | Hinge out of the snow, framing the snowman |
| Snowman | Lead | Flop +50 ms | 533 ms | Tips up as the firs rise, with the mitten following |
| Post office | Lead | Turn at 2.80 s | 533 ms | Opens toward the centre |
| Neighbour and red letter box | Support | Turn +50 and +100 ms | 517 and 550 ms | Follow the front roof, landing together |
| Dark spruce | Lead | River at 4.55 s | 650 ms | Unfolds, settles and waits through the final word |
| Four tiers of lamps | Lead | Win at 6.85 s, staggered by 0–283 ms | 250 ms each | Light from the foot of the tree upward |
| Pleated star | Lead | Win +333 ms | 683 ms | Turns out of the crease over the last lights |
| Mitten and postal flag | Support | Win +367 and +383 ms | 683 and 617 ms | Wave and lift while the star opens |
| Eight paper crystals | Support | Win +333–683 ms | 1.02–1.37 s | Drift down and turn in the margins, then stop |
| Pot and scorecards | Lead | Continue | 1.14 s overall | Count and rise in rank order above a still spread |
| Ornament and postcard | Lead | Selection or expansion | 240 ms, 250 ms open, 200 ms close | The chosen ornament swings. Tags appear after the moving button clears them |
| Confirmation | Support | Send | 220 ms | The stamp lands as the paper closes |

Scrub around **7.4 s** to see the star go from edge-on to a five-point silhouette. There is no looping snowfall. The table stops drawing between movements and under Results.

## Measurements

[Geometry, contrast and asset checks](review/measurements.json) · [Interaction and cadence checks](review/viewer-tests.json)

| Check | 390 × 844 | 844 × 390 |
| --- | ---: | ---: |
| Smallest gameplay gap | 4.12 pt | 5.10 pt |
| Smallest gap with Raise open | 4.12 pt | 7.38 pt |
| Smallest Results gap including rise and winner outline | 3.50 pt | 8.50 pt |
| Minimum Blinds glyph contrast | 7.42∶1 | 7.78∶1 |
| Minimum contrast across the full Blinds box | 7.42∶1 | 7.77∶1 |
| Opponent band luminance SD at preflop → win | 0.01709 → 0.01709 | 0.00990 → 0.01297 |
| Win SD relative to Tavern | 0.82× | 0.70× |
| Largest channel change behind the four nameplates | 0 / 255 | 0 / 255 |
| Peak rendered triangles and draw calls | 26,811 · 19 | 25,947 · 19 |
| Desktop hand cadence, worst street p95 interval | 60 Hz · 17.8 ms | 60 Hz · 18.1 ms |

- Each orientation used three hands (Classic 262 and 371, Wild 178) across six UI states, plus four next-deal and sitting-out captures. The test renders all 219 frames twice at 2×, once per regular and Raise layout. It compares the union of prop silhouettes, including light envelopes and flakes, against the game masks. There were zero overlapping pixels. Gaps are distances between pixel centres. Soft contact shadows and UI fringes below 96/255 alpha are excluded. Payout and XP intentionally cover the table and are checked separately in the viewer.
- Both Results outcomes include the cards’ 14 pt travel and the winner’s full 6% outline. The smallest sampled contrast for review and action labels was 6.07∶1. The original view at scroll offset zero matched the Expo capture pixel for pixel.
- Luminance SD measures variation across the opponent band on the bare scene. Even the compact Raise layout peaked at 1.11× the Tavern reference. A separate per-pixel comparison covers every captured nameplate rectangle over the hand.
- The GLB is **3,077,964 bytes** with **33,619 unique triangles** and two embedded 2048 × 2048 JPEG atlases. Materials use baked lighting. The seven separate [Results WebPs](results/) total 557,720 bytes. The 18.7 MB self-contained viewer also contains the original game frames and fallback poses. It is a review deliverable.
- Playwright exercised Chromium, WebKit, Chromium with WebGL disabled, touch, rotation, reduced motion and both Results flows. Cadence measures desktop Chromium WebGL render intervals on a GTX 1070 at 780 × 1688 and 1688 × 780. Each orientation had zero idle draws in 800 ms. The Results entrance ran at 60 Hz with zero underlying table draws. FFprobe checked every encoded frame timestamp separately.

**Open checks** include sustained frame rate and thermal behaviour on a physical phone, the native keyboard, safe areas, live room state and the actual skin picker. Device-sized browser tests cannot settle these. Integration depends on Pull up a chair, skin selection and app inputs for orientation, street, win and available space.

## Source and replay

- [Table authoring file](winter-pop-up-book.blend) has both scenes and marker poses. [Results](winter-results.blend) has the two spreads. [Stationery](winter-post.blend) holds the postcard and two ornament finishes.
- [Runtime GLB](winter-pop-up-book.glb) contains two scenes and cameras. The [Three.js adapter](source/scene.js) seeks `TallHand` or `WideHand` to `(frame - 1) / 60` seconds. Independently seek `TallLayout` or `WideLayout` to 0 for normal play, 1 to tuck the village clear of Raise, or 2 for sitting out. The last pose shortens the portrait banks for the spectator banner.
- [Viewer timing](source/hand.mjs), [viewer controls](source/studio.js), [score presentation](source/results.js) and [postcard styling](source/review.css) are editable outside the generated HTML. [build.py](source/build.py) records how the supplied winter study became this book. Running it replaces the authored book. Start from the included Blender files for normal revisions.

Run these from the repository root with the installed workspace packages, Playwright Chromium and WebKit, FFmpeg and FFprobe. The Blender steps used 5.4 alpha build `c424b0dabb27`. Set `$blender` to that executable if it is outside PATH. Keep a copy before regenerating assets.

```powershell
$art = "art/skins/winter-pop-up-book"
$src = "$art/source"
$book = "$art/winter-pop-up-book.blend"
$blender = "blender"

# Viewer-only edits reuse the embedded hand captures and stills.
node "$src/pack.mjs" --viewer
node "$src/viewer-test.mjs"

# Regenerate artwork after changes to the table.
& $blender -b --factory-startup --disable-autoexec $book --python-exit-code 1 -P "$src/bake.py" -- book 96
& $blender -b --factory-startup --disable-autoexec $book --python-exit-code 1 -P "$src/bake.py" -- props 256
& $blender -b --factory-startup --disable-autoexec $book --python-exit-code 1 -P "$src/export.py"
& $blender -b --factory-startup --disable-autoexec $book --python-exit-code 1 -P "$src/results.py" -- 100 96
& $blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P "$src/stationery.py" -- 96
node "$src/pack.mjs"
node "$src/viewer-test.mjs"
node "$src/film.mjs"
```

`pack.mjs` can recover the captures from the supplied index. `results.py` can read their layout there too. For clips alone use `film.mjs results`, `film.mjs portrait` or `film.mjs landscape`. For the comparison sheets use `film.mjs sheets` with the local winter study under `art/table-scene-revisions/renders/` and the checked Results stills present.

### Refreshing Expo masks

The current study reused the local game captures. To repeat the full geometry check, [capture.mjs](source/capture.mjs) needs a local Expo web export and creates fresh masks in `.tmp/sto-1338/`. It intercepts requests locally and uses a fictional guest. Run the following in a separate PowerShell session, then render the Results spreads again for the matching prop silhouettes.

```powershell
$art = "art/skins/winter-pop-up-book"
$src = "$art/source"
$blender = "blender"
$env:CI = "1"
$env:EXPO_NO_TELEMETRY = "1"
$env:EXPO_NO_DOTENV = "1"
$env:EXPO_OFFLINE = "1"
$env:EXPO_PUBLIC_LOCAL_API = "1"
$env:EXPO_PUBLIC_AUTH_URL = "http://127.0.0.1:8137"
Push-Location apps/mobile
try {
  node ../../node_modules/expo/bin/cli export --platform web --output-dir ../../.tmp/sto-1338/expo --max-workers 4
} finally {
  Pop-Location
}
node "$src/capture.mjs"
node "$src/capture.mjs" --second
node "$src/capture.mjs" --wild
node "$src/capture.mjs" --results
node "$src/capture.mjs" --loss
node "$src/capture.mjs" --sit
node "$src/capture.mjs" --sit --loss
& $blender -b --factory-startup --disable-autoexec "$art/winter-pop-up-book.blend" --python-exit-code 1 -P "$src/results.py" -- 100 96
node "$src/pack.mjs"
node "$src/check.mjs"
node "$src/viewer-test.mjs"
node "$src/film.mjs"
```
