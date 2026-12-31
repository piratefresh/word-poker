# Word Poker · Regular

## Pull up a chair

[Portrait gameplay](review/tavern-portrait.png) · [Landscape gameplay](review/tavern-landscape.png) · The same river hand in the Expo web app, with 1,040 in the pot.

[Portrait Results](review/tavern-results-portrait.png) · [Landscape Results](review/tavern-results-landscape.png) · With practice seed 262, WIND wins both pots. The same table stays behind the scorecards through rotation and resumes on the next deal.

Practice and online hands use [this scene](regular.glb) by default. The angled cameras frame the worn felt, far rail and wooden chairs. The hearth sits behind the rail. The taller window extends above the frame, with the moon and village visible through its lower panes. The [portrait](../../../apps/mobile/assets/images/table-skins/regular-table-portrait.webp) and [landscape](../../../apps/mobile/assets/images/table-skins/regular-table.webp) stills cover loading and GPU loss. The picker uses the landscape view. Turning off **3D table** in Account keeps the original 2D layout.

[Open the Blender file](regular.blend) at frame 1 to inspect either camera. Each curved [chair back](source/tavern.py) uses a different section of the same wood grain. The [material painter](source/paint.mjs) uses the first four unused plank rows for the rail trim, stone, sky and firebox, leaving the baize and remaining planks intact. The generator bakes short-range shadows into the furniture and masonry.

The five flames and their light loop on the eight-second `Idle` clip. The app requests 15 frames per second during play and stops the fire for reduced motion, reconnects, backgrounding and payout. The camera, table and seats stay still. The app hides the entire jug group, including its shadow and ring. `SHOW_REGULAR_JUG` also keeps the sound switch, impact, sip and win delay off.

## Archived jug study

The packaged inspection pages and recordings below document the earlier jug study. They have their own embedded scene.

[Play a practice hand](practice.html) · [Watch Raise over the jug](review/wager.mp4) · [Portrait slam and sip](review/portrait-slam.mp4) · [Landscape slam and sip](review/gameplay-slam.mp4) · [Inspect the 3D skin](index.html) · [Fixed-camera sip sequence](review/offscreen.mp4) · [Storyboard](review/storyboard.png) · [First hit in detail](review/first-hit.png) · [First slam at 1× and ¼×](review/hammer.mp4) · [Game views](review/overview.png) · [2D and 3D](review/comparison.png) · [Jug sequence](review/jug.png) · [Watch the close-up](review/tankard.mp4) · [Blender](regular.blend) · [GLB](regular.glb)

A dark, moss-worn felt with a frayed edge on worn walnut, with a single oak beer jug. The handle faces right in both orientations. In portrait it extends over the stitching onto the wooden margin. In landscape the jug straddles the left edge of the felt, leaving the middle free for the pot and rack. Preflop starts clear. On the flop the jug comes in from above the outer edge of the table and slams down, throwing a little foam over the rim. At each of the next three stages the jug lifts clear of its damp ring, leaves the picture for a sip and comes back with less beer. Three sips empty the jug. Every strike lands upright in the same spot. The empty jug gives a short toast on a win. The game owns the pot and betting chips.

| View | Full hand | Deal and flop | Drinking | Raise and win | Clean renders |
| --- | --- | --- | --- | --- | --- |
| Portrait · 390 × 844 | [MP4](review/portrait.mp4) | [Clear](review/portrait-preflop.png) · [Splash](review/portrait-slam.png) · [Served](review/portrait-game.png) | [Lift](review/portrait-sip.png) · [Away](review/portrait-away.png) · [River](review/portrait-river.png) | [Raise](review/portrait-raise.png) · [Winner](review/portrait-winner.png) | [Full](review/portrait-clean.png) · [Toast](review/portrait-win.png) |
| Landscape · 844 × 390 | [MP4](review/landscape.mp4) | [Clear](review/landscape-preflop.png) · [Splash](review/landscape-slam.png) · [Served](review/landscape-game.png) | [Lift](review/landscape-sip.png) · [Away](review/landscape-away.png) · [River](review/landscape-river.png) | [Raise](review/landscape-raise.png) · [Winner](review/landscape-winner.png) | [Full](review/landscape-clean.png) · [Toast](review/landscape-win.png) |

### Jug audio

The mobile effects use the 48 kHz mono samples from [knock.mjs](source/knock.mjs), encoded as 112 kbps MP3s. `knock(0)` through `knock(4)` supply the four landings and toast. For each sip, keep the 280 ms from `drink(0)` through `drink(2)` and append 270 ms of silence before encoding. Without that tail, Android can finish buffering and stop the audio track before the sip plays.

- [Android portrait win](review/android-portrait.mp4) and [landscape loss](review/android-landscape.mp4) show the release build on an Android emulator. Both screen recordings are silent.
- [Two players reconnecting](review/online-reconnect.mp4) shows the exported web app against a local Colyseus room. Listen to the left player's jug. The right player misses the turn and returns with the correct fill. Only the left player toasts.

## Play the offline preview

Open [practice.html](practice.html) in a current desktop browser. This file contains the Expo practice game, its dictionary and CPU opponents, the 3D scene and an in-memory practice account. It runs from disk with networking disabled.

- **Call $20** when the turn indicator reaches you. The flop lands and the jug slams down as you regain control. The opening impact is at **2.20 s** in both the [portrait](review/portrait-slam.mp4) and [landscape](review/gameplay-slam.mp4) excerpts.
- **Check** to take the first sip, then **Call $80** for the next. Open **Raise** on the river. The slider overlays the full-size jug in portrait. Drag the knob, choose **½ POT**, then tap outside the panel to dismiss it. Select **W I N D**, **Call $240** and **Submit word** to follow the recorded hand.
- **Rotate** preserves the current deal and the beer level. **Restart** repeats the seeded deal. The speaker toggles effects where Web Audio is available. The first player action unlocks sound.
- Reduced motion switches straight to the new fill level. The original 2D table and a software-rendered rack keep the game playable without WebGL.

## Inspect the skin

Open `index.html` directly in a browser. The model, renderer, typefaces, practice screens and original 2D backgrounds are embedded. No server or login is needed.

- Choose **Inspect jug** and **Slam** to replay the first impact. If the jug is already on the table, it lifts out of view first. Tap **1×** beside the timeline to switch to **¼×**. **Q** switches speed and **H** replays the slam. For a direct slow-motion replay, open [the close-up](index.html?wide&inspect&slow&slam).
- **Play hand** runs a 16-second sequence with captured practice screens. **Flop** replays the entrance. **Take a sip** advances one drink at a time. After a pause or scrub it finishes the drink already in progress. **Serve jug** starts again.
- **Inspect jug** or a tap on the jug opens the close-up. Drag or use the arrow keys to orbit. Double-click or press **Home** to reset. The slam, sip controls and timeline work here too.
- Use the **Hand** menu for a fixed pose, including Wild and sitting out. At the river, try **Raise**. The panel opens in front of the jug. The jug, its shadow and its wet ring keep their position and scale in both orientations. Use `practice.html` to drag the live slider.
- **S** serves or takes a sip, **W** replays the win, **I** inspects, **R** rotates, **G** switches the game overlay, **B** compares 2D, **F** expands and **Esc** returns. **M** toggles the wooden impacts, first splash and offscreen sips. Sound starts off and requires Web Audio.
- The viewer respects reduced motion and uses a stationary sparkle on a win. Choose **2D** at any time. A missing or lost WebGL context brings back the original tabletop and mat automatically.

The two full hands in the table above and the three short preview excerpts were recorded from a local Expo practice build using [the integration harness](source/practice.mjs). The videos show the previous felt. [The overview](review/overview.png) uses fresh screenshots of the worn felt from the Expo web app at preflop, flop, turn and river. The default sheet builder reads the old videos, so refresh the recordings before regenerating the overview. The other boards and individual stills use the inspection viewer or a close-up render. The CPU hand uses seed 262. WIND scores 22 and takes the 1,040 pot. The harness puts this GLB behind the game and holds the payout overlay while the toast plays. The only audio in the movies comes from the jug and foam. To account for display latency, the encoder matches the lower hoop in each recording against a render of the exact contact pose. The [playable version](source/game.js) follows the phase, betting controls and outcome in the running game. The separate inspection viewer uses captured controls and a fixed sequence.

## Animation and placement

For the optional jug study, seek to frame 73 in either Blender scene for the served pose. Load the corresponding GLB scene and camera. Play only its `Tall` or `Wide` clips. The GLB starts at preflop. The jug is full size and beyond the camera edge. A soft shadow reaches the wood before the jug touches down.

| Event | Blender frame at rest | Hand clip, seconds | Table contact, Blender frame | Fill |
| --- | ---: | ---: | ---: | --- |
| Preflop or new hand | 1 | 0 | — | Offstage |
| Flop | 73 | 1.20 | 28 | Full |
| Turn | 181 | 3.00 | 154 | Two thirds |
| River | 289 | 4.80 | 262 | One third |
| Final word | 397 | 6.60 | 370 | Empty |

The entrance takes 0.45 seconds on the `Hand` clock. Each sip starts at the previous resting pose, lifts vertically for 150 ms and arcs out toward the nearest corner. The beer level changes only while the whole jug is beyond the frame, 0.55–0.80 seconds after pickup. The grip straightens on the way in. The jug hits the same spot 1.35 seconds after pickup. Every fall ends with nine frames of straight downward travel. The first strike accelerates sharply in the final frames and stops with very little bounce. A shared parent moves the jug and tabletop together for 180 ms while the camera and controls stay fixed. Later strikes use constant acceleration and rebound a little farther. Both horizontal axes stay fixed through contact.

[The foam mesh](source/splash.py) uses eight shape keys to carry the crest, droplets and drips from contact at frame 28 to frame 73. The crest peaks five frames after impact. It stays hidden on every subsequent strike. The remaining beer ripples as it settles. A Kling 4.5 video of a physical slam informed the timing of the stop, foam surge and sound. The model, motion curves, splash and synthesized effects are all local assets.

Advance `Hand` from the previous stop to the next when a street starts, then hold. Use the same time when switching orientations. To skip animation, seek straight to the next stop. The [renderer](source/scene.js) accepts `draw(idleSeconds, winSeconds, layout, handSeconds)`. The [preview clock](source/hand.mjs) adds reading time between streets.

- `Idle` loops over eight seconds. Foam and bubbles move independently of the hand.
- `Win` runs once over 1.65 seconds with `Hand` held at 6.60. Blender frames 406–505 cover the toast. Use 0.99 seconds for the static win pose.
- Use `TallLayout` at 0 throughout play, including while betting. The old Raise key at 1 has exactly the same transform as 0. Only sitting out uses the alternate pose at 2, which lifts the portrait placement clear of the banner at the same scale. Landscape keeps the jug on the left. The corresponding Blender samples are 1, 507 and 508.
- The jug, staves, hoops, rivets, grip, inside floor, liquid, foam, droplets and shadows are geometry. A pair of rotated transforms shears the beer surface to keep it level inside the tilted cylinder. Each contact drives the rebound, the shadow and a damped ripple. [The sound effect](source/knock.mjs) uses damped resonances with a short second tap. A burst of fizz and four drops follow the first hit. A soft glug marks each offscreen sip.

## Validation

The GLB contains two packed 2048 × 2048 atlases. With the jug hidden, the game draws the room in four calls per view. Portrait uses 7,448 triangles and landscape uses 7,279. The [scene checks](source/check.mjs) verify the furniture, moving flames and light, and fixed camera and table at all five stops. The clearance checks below include the optional jug in the authoring rig.

| View | Closest UI during play | Raise, excluding the overlay | Sitting out | Lowest Blinds contrast |
| --- | ---: | ---: | ---: | ---: |
| Portrait | 27.97 pt | 28.47 pt | 13.79 pt | 7.84 to 1 |
| Landscape | ≥40 pt | ≥40 pt | ≥40 pt | 8.03 to 1 |

[Geometry checks](review/measurements.json) compare the projected meshes against 23 game captures per view, including two Classic hands, Wild, Raise, a winning hand, the next deal and sitting out. The sweep samples the hand and win at 60 Hz and the idle at 30 Hz. The foreground masks omit the turn glow and alpha below 96/255. The geometry sweep excludes the tavern, table, mat and contact shadows. The smallest screen-edge margin with the jug over its footprint was 10.12 pt in portrait and 12.09 pt in landscape. The lift and return deliberately cross the edge of the frame. The UI clearance test runs through those crossings too. Inside the wager panel it checks the underlying gameplay mask, records the pixels intentionally covered by the panel and verifies the overlap occurs only in portrait. Contrast uses the opaque Blinds glyphs. These measurements apply to the tested screens.

The [previous viewer report](review/viewer-tests.json) predates the worn felt. On the new felt, repeated draws of an identical landscape frame differed by up to 2 out of 255 per channel. The viewer test allows 1. The [offline viewer checks](source/viewer-test.mjs) exercise desktop Chromium, Firefox and WebKit at six viewport sizes. They cover the right-facing grip, the empty deal, fill levels, vertical landings, complete offscreen travel in both game and inspection views, contact frames, the timing of the opening splash, playback speed, scrubbing, interrupted lifts and returns, controls, rotation, comparison and reduced motion. Chromium also tests WebGL failure and context loss. The Windows WebKit runner lacks Web Audio. [Practice checks](review/practice.json) compare HUD bounds with the skin enabled and hidden on the same frame. [Playable game checks](review/play-tests.json) play through the payout and next deal in both orientations in Chromium. The tests drag the slider over the stationary jug, select the half-pot preset and dismiss the panel. Additional checks cover reduced motion, software rendering and restarts in Firefox and WebKit. No physical phone was used. Video frame rate describes the encode.

## Rebuild

Run from the repository root with Blender 5.4, FFmpeg, Node and Playwright browsers on the machine. The saved `.blend` contains the rig and packed textures. The exporter reuses the GLB writer from `art/skins/hologram-table/source/glb.py`. The downloadable archive includes that helper beside the exporter for independent use. Keep `index.html` and `practice.html` when rebuilding without the original captures and Expo export. The builders reuse the embedded source data.

The repository's installed packages work as-is. For an isolated copy the tested versions were `three@0.188.0`, `playwright@1.64.0`, `pngjs@3.4.0` and `esbuild@0.28.2`. Install the Playwright Chromium, WebKit and Firefox browsers for the full test run.

```powershell
$skin = "art/skins/regular"
$src = "$skin/source"

# Optional. Replaces the Blender scene from the procedural sources.
node "$src/paint.mjs"
blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P "$src/build.py"

# Export the current Blender scene, regenerate the app stills and check both views.
blender -b --factory-startup --disable-autoexec "$skin/regular.blend" --python-exit-code 1 -P "$src/export.py"
node "$src/film.mjs" --table
node "$src/check.mjs"

# Optional jug study and review material.
node "$src/pack.mjs"
node "$src/play.mjs"
node "$src/viewer-test.mjs"
node "$src/play-test.mjs"
node "$src/film.mjs" --stills --tankard --hammer --offscreen
node "$src/sheet.mjs"
```

Running `film.mjs` with no flags rebuilds the stills and the three jug studies. To regenerate the live recordings, point `WORD_POKER_EXPO` at the local Expo web export with `client/` and `server/offline.html`, run `node "$src/practice.mjs" --record`, then `node "$src/film.mjs" --live`. The local export defaults to `.tmp/sto-1337/expo`. Playwright handles practice requests locally.

To refresh the actual game embedded in the playable file, run `node "$src/play.mjs" --capture`. The [builder](source/play.mjs) adapts asset paths, skips the default 3D tavern and adds a CanvasKit software fallback within the packaged copy. It checks the structure of the export before applying those changes. Regenerating the export with a different bundler or version of Skia may require updating these checks. [The bridge](source/offline.js) resolves files and practice data in memory.

Scratch files go to `.tmp/regular` unless `WORD_POKER_ART_WORK` is set. Only refreshing the reference data requires the original capture folders. Set `WORD_POKER_CAPTURES` and `WORD_POKER_WIN` or use `.tmp/sto-1339` and `.tmp/sto-1342/game`. Run `practice.mjs --fallback` before `pack.mjs --capture` to refresh the original 2D backgrounds and UI. Use `check.mjs --refresh-masks` to update the compressed foreground masks.
