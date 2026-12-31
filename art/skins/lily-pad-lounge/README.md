# Lily Pad Lounge

Open [the pond](index.html) directly in a browser. **New paths** gives both fish
a new route. Tap the pond to fill the view. Space pauses, R rotates, W opens
the lotus, and Escape restores the controls. The game overlays are captured
examples. The fish and flower render live.

The [portrait](review/portrait.mp4) and [landscape](review/landscape.mp4) clips
show the same 20-second sample as the editable fish in [Blender](lily-pad-lounge.blend).
Choose the Portrait or Landscape scene and play frames 1–480. Frame 0 keeps the
undeformed parts for baking. The original lotus win occupies frames 1–40.

## In the game

Choose **Play Solo → Offline → Lily Pad → Deal** with 3D tables enabled.
The [swim controller](../../../apps/mobile/src/components/screens/game/backdrop/pond-motion.ts)
chooses a new path while a fish is covered by the leaf. It moves both rigs on a
plane below the rim, bends the tail into turns and drives the fin strokes.
The water, petals and notched leaf use the same depth buffer. Each fish has its
own random stream and keeps swimming through Results and the next deal. The
two GLB win clips animate the flower independently. After a win, tap **Continue**
to see the scores over the open lotus. Rotate the phone and check that the
same hand stays on screen while the countdown runs. Reduced motion holds the
pond still with the pearl up. If the renderer is unavailable, Results uses
the standard felt.

## Rebuild

Run from the repository root with the workspace dependencies, Blender, FFmpeg
and Playwright Chromium installed. The two atlas passes and the poses for
Blender go in `.tmp/sto-1344`. The packer uses the captured game overlays from
the adjacent Soup of the Day preview.

```sh
blender -b art/skins/lily-pad-lounge/lily-pad-lounge.blend -P art/skins/lily-pad-lounge/source/pond.py -- 112
blender -b art/skins/lily-pad-lounge/lily-pad-lounge.blend -P art/skins/lily-pad-lounge/source/model.py
node art/skins/lily-pad-lounge/source/pack.mjs
node art/skins/lily-pad-lounge/source/film.mjs
```

After changing the swim, run the following command to update the sample
keyframes. It saves the Blender file in place.

```sh
blender -b art/skins/lily-pad-lounge/lily-pad-lounge.blend -P art/skins/lily-pad-lounge/source/swim.py
```

Run `node art/skins/lily-pad-lounge/source/viewer-test.mjs` with Playwright
Chromium and WebKit to check both layouts, reduced motion and the still fallback.
