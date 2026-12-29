# Under the sofa · STO-1340

Open [the table](index.html), [the result](results.html) or [the hand review](review.html) in a browser. The standalone `index.html` (16.98 MB) embeds Three.js, the model, fonts, stills and captured game screens. The two shortcut pages work alongside it. No server, account or network is needed.

| Watch on a phone | Portrait · 780 × 1688 | Landscape · 1688 × 780 |
| --- | --- | --- |
| Clean win, normal hand, Raise and payout · 14 s | [Table](review/portrait.mp4) | [Table](review/landscape.mp4) |
| Both outcomes, hand review, confirmation and next deal · 23 s | [Results](review/results-portrait.mp4) | [Results](review/results-landscape.mp4) |

[Gallery comparison](review/comparison.png) · [Deal through win](review/streets.png) · [Win and loss](review/results.png) · [Review and buttons](review/hand-review.png)

## Try a hand

- **Play hand** runs a captured hand. Choose **River** to open and close **Raise**, or **Wild hand** for a held power. The normal tray, tiles, buttons, amounts, players and timers come from the local Expo game. This preview has no game engine or Wallet connection.
- Tap either bunny or press **W** to replay the win. **G** hides the game, **R** rotates, **Space** plays or pauses and **Esc** leaves full view. After an uninterrupted win, the meter shows the render rate.
- From **Final word**, tap **Submit Word** and **Continue** to see WIND win for 22 points. Choose **XP panel** and **Continue** for the hand where IN takes third and Jay wins with ZEDS. The screen picker can also open **Results · win** or **Results · loss** directly. **Show original** compares against the captured Results screen.
- Tap **Review** in the stitched header or scroll down. **Scores** returns to the four seats. **Deal another** shows the next hand with the captured balances. **Sit out next hand** changes it to **Watch next hand**. **Deal me in** undoes the choice. **Main menu** returns to the preview table.
- Pick one of five sewing buttons. **Tell us more** opens six tags and a note of up to 500 characters. A rating, tag or nonblank note enables **Confirm**. Rotation and comparison preserve the draft. Confirm clears it in memory and shows a local thank-you. Nothing is stored or sent.

## Art and motion

The [original sofa study](review/comparison.png) supplies the timber, fringe, slipper and cast. One curled corner reveals the cream face and red diamond of the dropped violet card. The lost Q lies tilted against the coins. The marble, crayon and two dust bunnies stay along the edges. Separate layouts move the right-side objects clear of Raise and the spectator banner. The camera and light behind the names stay fixed.

Both the [table rig](under-the-sofa.blend) and the [GLB](under-the-sofa.glb) contain two fixed cameras. `TallHand` and `WideHand` run at 60 authored samples per second. Seek to `(frame - 1) / 60`. Set `TallLayout` or `WideLayout` to 0 for play, 1 for Raise or 2 for sitting out.

| Frame | Beat |
| --- | --- |
| 1, 39, 78, 117 | Deal, flop, turn and river. A left ear flick and two staggered blinks leave the tiles easy to read. |
| 117–166 | The vacuum enters from the right in portrait and from behind the fringe in landscape. The brushes spin under the warm headlight. |
| 135, 146 | Lilac ducks first. Peach follows eleven frames later. Their ears fold, rebound and settle. |
| 166–219 | The bumper steers into place. The brushes coast to a stop. |

Whoever wins, the vacuum rolls in and both bunnies duck. The payout and XP panels hold frame 219. [Both Results screens](review/results.png) keep that pose and the headlight on. In the [Results scene](sofa-results.blend), frame 219 highlights Jay and frame 220 highlights you. The next deal starts at frame 1 with the vacuum gone, even if you sit out.

Reduced motion follows the OS or the viewer switch. It skips the roll-in and shows the parked vacuum and folded ears immediately for either outcome. The same stills work without WebGL.

[Results](sofa-results.blend) uses a separate overhead camera. The captured words, positions, pots and scores sit on plum plates. The [control artwork](sofa-controls.blend) is rendered at each layout's exact proportions, including the open and closed stitched panels. The labels, tags, note and choices are live HTML. The 1.14 s entrance follows the game. The panel opens in 250 ms and closes in 200 ms with Confirm held under the thumb.

## Checks

[Geometry and contrast](review/measurements.json) · [Offline interaction and timing](review/viewer-tests.json)

| Measured at 2× | 390 × 844 | 844 × 390 |
| --- | ---: | ---: |
| Maximum triangles drawn | 18,872 | 18,462 |
| Maximum calls | 20 | 20 |
| Nearest prop to game UI, play / Raise | 5.5 / 5.5 pt | 7 / 6 pt |
| Vacuum path to UI, play / Raise | 5.5 / 6.96 pt | 7 / 9.39 pt |
| Nearest prop to Results UI when Jay wins, settled / rise / 6% pulse | 9.5 / 9.5 / 3.5 pt | 22.5 / 12 / 22.5 pt |
| Minimum Blinds contrast | 7.73:1 | 8.23:1 |
| Brightest pixel behind a nameplate, linear luminance | 0.02990 | 0.03739 |
| Lowest sampled Results or review text contrast | 6.28:1 | 6.34:1 |

The **1,432,028-byte GLB** shares animated meshes across views for a total of **25,102 unique triangles**. The two embedded 2048 × 2048 JPEG atlases use baked Cycles lighting and unlit materials. The overhead Results artwork, controls, game captures and browser runtime are separate from the GLB. All three Blender files reopened with zero external dependencies. Blender also imported the GLB with both cameras and all four tracks.

The checks covered 219 frames each for play and Raise in both orientations. They compared the mesh silhouettes, including both brushes, lamp pool and prop shadows, with 18 gameplay masks per orientation. They also checked both subsequent deals and spectator views, the Results entrance, winner highlight and 44 pt minimum actions at full view. Distances measure pixel centres against foreground alpha of at least 96/255, excluding soft UI shadows. No overlaps were detected. No colour channel moved under a nameplate. The original-screen comparison matched the captured pixels exactly.

The win ran at 60.0 fps in desktop Chromium on a GTX 1070 at both sizes, measured at WebGL frame submission during Play hand. The 95th-percentile frame interval was 17.7 ms in portrait and 17.8 ms in landscape. There were no idle draws over 800 ms. Both Results entrances ran at 60 Hz with no table redraws. Chromium and WebKit covered rotation, both outcomes, rating and confirmation. The reduced-motion checks verified the parked XP poster and the reset after both next-hand choices in each orientation. A separate WebGL-disabled pass exercised the same flow, and simulated context loss in Chromium restored the parked still.

All four silent H.264 clips are fast-start MP4s in 4:2:0 at 60 fps. FFmpeg decoded all 4,440 frames and the frame timestamps were evenly spaced. During timed playback, desktop Chromium dropped one frame at 0.033 s in each Results clip and the portrait table clip, during the opening holds. It reported no stalls.

**Device check** · A physical phone has yet to be tested. Replay a win in each orientation and compare the meter after several hands. Sustained frame rate, thermal behaviour, the native keyboard and safe areas are unverified. Live integration needs the “Pull up a chair” table, a skin picker and a signal when any player wins. This preview uses captured hands and manual cues. It does not change Play Solo or the app.

## Rebuild locally

Tested with Blender 5.4 alpha `c424b0dabb27`, Node 24.15, Three r188, Playwright 1.64 and FFmpeg 7.0.2. From the repository root in PowerShell, set `$b` to Blender. Keep the current viewer and back up any manual edits before regenerating files.

```powershell
$art = "art/skins/under-the-sofa"
$src = "$art/source"
$rig = "$art/under-the-sofa.blend"
$env:PYTHONDONTWRITEBYTECODE = "1"

# Reuse the model, existing WebPs, captures and posters for viewer-only changes.
node "$src/pack.mjs" --viewer
node "$src/viewer-test.mjs"
```

A fresh checkout includes the editable rig. Start with `bake.py` to keep it. The optional `build.py` step replaces the rig and requires the local gallery source `art/table-scene-revisions/sofa.blend`. The Results script can recover the game geometry from the packaged HTML.

```powershell
# & $b -b --factory-startup --disable-autoexec art/table-scene-revisions/sofa.blend --python-exit-code 1 -P "$src/build.py"
& $b -b --factory-startup --disable-autoexec $rig --python-exit-code 1 -P "$src/bake.py" -- 144
& $b -b --factory-startup --disable-autoexec $rig --python-exit-code 1 -P "$src/export.py"
& $b -b --factory-startup --disable-autoexec $rig --python-exit-code 1 -P "$src/results.py" -- 100 88
& $b -b --factory-startup --disable-autoexec --python-exit-code 1 -P "$src/controls.py" -- 112
node "$src/pack.mjs"
```

The full geometry check also needs the original masks in `.tmp/sto-1340/`. This pass used copies of the existing Classic 262, Classic 371, Wild 178 and both Results captures from `.tmp/sto-1339/`. To refresh them from a matching local Expo web export with `client/` and `server/` in `.tmp/sto-1340/expo/`, run the following **before** rendering Results. Playwright serves the files from disk and intercepts the API requests.

```powershell
node "$src/capture.mjs"
node "$src/capture.mjs" --second
node "$src/capture.mjs" --wild
node "$src/capture.mjs" --results
node "$src/capture.mjs" --loss
node "$src/capture.mjs" --sit
node "$src/capture.mjs" --sit --loss
```

Run the timing test by itself. The three film commands below regenerate the four clips from the packaged viewer. To also rebuild the comparison sheets, run `film.mjs sheets` with the checked stills and the local gallery render `art/table-scene-revisions/renders/sofa-portrait-win.png` available.

```powershell
node "$src/check.mjs"
node "$src/viewer-test.mjs"
node "$src/film.mjs" portrait
node "$src/film.mjs" landscape
node "$src/film.mjs" results
```
