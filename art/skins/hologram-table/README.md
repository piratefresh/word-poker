# Hologram table · STO-1339

[Open the standalone preview](index.html) · [Hand review](review.html) · [Results](results.html) · [Original study and new table](review/comparison.png)

Open `index.html` in a browser. You can copy that one file anywhere. It contains the GLB, Three.js, the game captures, controls, stills, fonts and licenses. The two shortcuts use the adjacent index.

| Silent H.264 clips · 60 fps | Portrait · 780 × 1688 | Landscape · 1688 × 780 |
| --- | --- | --- |
| Clean win, hand, Raise and payout · 14 s | [Portrait](review/portrait.mp4) | [Landscape](review/landscape.mp4) |
| Win, feedback, next deal, alternate loss and sitting out · 23 s | [Portrait Results](review/results-portrait.mp4) | [Landscape Results](review/results-landscape.mp4) |

[Five stages](review/streets.png) · [Win and loss](review/results.png) · [Buttons, note and confirmation](review/hand-review.png)

## Try the hand

- Start on the settled win. Tap the projected **W** or the star button to replay it. **Play hand** starts at preflop. On the river, tap **Raise** and **Close** to see the right projector tuck clear of the panel. The eye hides the captured game and full view fits the phone to the window.
- **Submit Word** on the final screen and **Continue** on the payout lead to the win. WIND scores 22 points and wins $1,040 across both pots, or $700 net. Choose **XP panel** and **Continue** or **Results · loss** for the hand where IN loses to Jay.
- Scroll past the scores or tap **Review**. Tap a chip to rate from one to five. **Tell us more** opens six selectable tags and an optional 500-character note. The draft follows rotation and comparison. **Send** clears the note and shows a local confirmation. The preview makes no network requests and saves no feedback.
- **Deal another** shows a capture with the corresponding new stacks. **Sit out next hand** switches it to **Watch next hand**. **Deal me in** reverses the choice before the deal. **Main menu** and Back return to the river in the preview. **Show original** compares the captured app Results at the same scroll position.
- On desktop, use Space to play or pause, W for the win, G for the game layer, R to rotate and Escape to leave full view. The slider seeks through the hand or Results entrance. The device's reduced-motion preference overrides the animation switch.

This is a local art preview using four-player Expo captures. The gameplay controls demonstrate selected screen changes. There is no live hand, server connection, wallet or rating endpoint.

## Art and timing

[Table rig](hologram-table.blend) · [Results rig](hologram-results.blend) · [Buttons and chips](hologram-controls.blend) · [Runtime GLB](hologram-table.glb)

The original `art/table-scene-revisions/holo.blend` supplied the starting metalwork, W and chip design. The new cameras keep the projected props at the sides. A broad grid, copper edges and amber accents tie the red glass to the ordinary wooden tray. The area behind the opponents contains only the dim rim and feathered shafts. The Results decks use separate orthographic views of the same projectors, including the two-chip loss and five-chip win. The five control bakes form the keys, frame and rating chips. Text, choices, focus, scrolling and feedback remain live.

The GLB has two fixed-camera scenes. Use each scene's own camera and hand track (`TallHand` or `WideHand`). Seek by `(frame - 1) / 60` seconds. Its independent layout track (`TallLayout` or `WideLayout`) uses 0 for play, 1 for Raise and 2 for sitting out. The fixed lighting and metalwork are baked for these camera positions. The block, scan lines, shafts, chips, glints and rim sweep use geometry. The viewer holds the last drawn frame between cues.

| Cue | Time | Motion |
| --- | --- | --- |
| Play | Frames 1, 39, 78, 117 | A small lift and scan between streets settle before each reading hold. |
| Win | 117–219 | The block rises, turns once and settles. The two gold inlays sweep from the left toward the stack over frames 124–192. |
| Chips | Starts at 129, 147, 162 | The three arrivals overlap. They touch down at 153, 170, 185 and settle with a short rebound. Small glints follow. |
| Results | 1.14 s | The amounts count up, seats rise 14 pt in rank order and the winning outline pulses once. A pinned header leaves the four scores in view. Landscape opens 14 pt down. |
| Hand review | 160 ms selection · 250 ms open · 200 ms close | The chip lifts, the panel opens between controls and the local confirmation replaces it. |
| Reduced motion or no WebGL | Immediate | A shared resting image holds the block and scan still. Raise has its own pose. The win cuts straight to the gold rim and all five chips. Scores and review controls settle immediately. |

## Measured in the offline preview

| Rendered at 2× | 390 × 844 | 844 × 390 |
| --- | ---: | ---: |
| Triangles per view | 17,727 | 17,703 |
| Draw calls | 16 | 16 |
| Closest prop gap during play | 7 pt | 7.5 pt |
| Closest prop gap with Raise open | 10.31 pt | 7.5 pt |
| Results including entrance and winner pulse | 8.5 pt | 12.5 pt |
| Minimum Blinds glyph contrast | 10.89∶1 | 10.29∶1 |
| Blinds using the brightest pixel in the full box | 10.77∶1 | 10.17∶1 |
| Maximum background luminance under a nameplate | 0.03019 | 0.04663 |
| Maximum RGB change under a nameplate | 0 | 0 |
| Peak area of all transparent geometry | 2.75% | 6.23% |
| Peak area of just the two beams and their halos | 2.45% | 5.82% |

- [Geometry and contrast](review/measurements.json) cover 219 frames per layout and orientation. The union includes even the transparent ends of the beams. Each orientation uses 18 masks from Classic seeds 262 and 371 and Wild seed 178 across six states, plus four captures of the next deal or sitting out. There were zero prop intersections. Gaps measure pixel centre distances, excluding UI fringes and shadows below 96/255 alpha. Payout and XP are deliberate overlays.
- Both Results outcomes were checked against projected Blender triangles, including the full winner outline at 6% expansion. The smallest sampled action or feedback label contrast was 7.39∶1. The target was 4.5∶1. Full-size feedback and next-hand hit areas are at least 44 pt. The unmodified Results comparison matched the original capture pixel for pixel.
- The GLB is 1,591,608 bytes with 22,529 unique triangles and two embedded JPEG atlases of 2048 × 2048 and 1024 × 1024. Limits are 4 MB, 40,000 triangles, 20 draws and two 2048 px atlases. The [nine separate Results images](results/) total 377,280 bytes. The standalone HTML also embeds the review tools and original captures.
- [Viewer checks](review/viewer-tests.json) exercised Chromium, WebKit and a fallback with WebGL disabled. Desktop Chromium on a GTX 1070 recorded about 60 draws/s during the win, no intervals over 25 ms on the measured replays and zero draws during an 800 ms idle window. The Results entrance ran at about 60 updates/s with no simultaneous table redraws.
- [Transparency comparison](review/glow.json) alternated the same 12-frame bursts 36 times per variant. The median paired cost of the two beam draws was about 0.01 ms portrait and 0.02 ms landscape. This wall-clock check includes a synchronizing readback and is sensitive to desktop timing noise. Coverage counts front-facing geometry including invisible fringes with opaque depth disabled.
- FFmpeg decoded all 4,440 frames with continuous 60 fps timestamps. On desktop Chromium, full clip playback reported zero or one dropped frame per start and none after startup. A closer test placed that drop within the first 23 ms, during the opening still. The video player and the interactive WebGL viewer were measured separately.
- **Still unverified** on a physical phone are sustained frame rate, heat, native safe areas and the on-screen keyboard. The live app, skin selection, native renderer and win signal were outside this preview.

## Rebuild from the repository root

Keep a copy of the art before regenerating it. Use the installed workspace packages, Playwright, FFmpeg and FFprobe. The Blender files were authored in 5.4 alpha build `c424b0dabb27`. Set `$blender` to that executable. Work files go in `.tmp/sto-1339/`.

```powershell
$art = "art/skins/hologram-table"
$src = "$art/source"
$table = "$art/hologram-table.blend"

# For viewer-only changes, reuse all embedded art and captures.
node "$src/pack.mjs" --viewer
node "$src/viewer-test.mjs"

# Optional reconstruction of the editable rig from the local gallery original.
# This replaces the new table rig. Omit it to keep manual Blender edits.
& $blender -b --factory-startup --disable-autoexec "art/table-scene-revisions/holo.blend" --python-exit-code 1 -P "$src/build.py"

# Bake and export the new rig, Results and controls.
& $blender -b --factory-startup --disable-autoexec $table --python-exit-code 1 -P "$src/bake.py" -- 112
& $blender -b --factory-startup --disable-autoexec $table --python-exit-code 1 -P "$src/export.py"
& $blender -b --factory-startup --disable-autoexec $table --python-exit-code 1 -P "$src/results.py" -- 100 128
& $blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P "$src/controls.py" -- 80
node "$src/pack.mjs"
node "$src/viewer-test.mjs"
node "$src/glow-test.mjs"
```

The supplied index contains the captured hand and Results geometry. The full overlap check also needs the original masks and the `*-props.json` files from the Results bake. This build reused the existing local masks. To refresh them with a matching offline Expo web export, use the following in a separate PowerShell session with the paths above. Playwright intercepts the requests locally and supplies a fictional guest.

```powershell
$env:CI = "1"
$env:EXPO_NO_TELEMETRY = "1"
$env:EXPO_NO_DOTENV = "1"
$env:EXPO_OFFLINE = "1"
$env:EXPO_PUBLIC_LOCAL_API = "1"
$env:EXPO_PUBLIC_AUTH_URL = "http://127.0.0.1:8137"
Push-Location apps/mobile
try {
  node ../../node_modules/expo/bin/cli export --platform web --output-dir ../../.tmp/sto-1339/expo --max-workers 4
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
& $blender -b --factory-startup --disable-autoexec $table --python-exit-code 1 -P "$src/results.py" -- 100 128
node "$src/pack.mjs"
node "$src/check.mjs"
node "$src/viewer-test.mjs"
node "$src/glow-test.mjs"
node "$src/film.mjs"
```

Run the performance checks individually with Blender and FFmpeg idle. To record only clips, pass `portrait`, `landscape` or `results` to `film.mjs`. The `sheets` option uses the checked stills and the local gallery render `art/table-scene-revisions/renders/holo-portrait-win.png`.
