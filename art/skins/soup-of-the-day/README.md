# Soup of the day · [STO-1342](https://linear.app/magnus-adhd-brain/issue/STO-1342/skin-soup-of-the-day)

[Offline preview](index.html) · [Four views](review/overview.png) · [Spoon rescue](review/rescue.webp) · [Blender scene](soup-of-the-day.blend) · [Mobile model](soup-of-the-day.glb)

| View | Clean | River | Winner | Clean rescue and offline hand |
| --- | --- | --- | --- | --- |
| Portrait · 390 × 844 | [Before](review/portrait-clean.png) · [After](review/portrait-win.png) | [Game](review/portrait-game.png) | [WIND](review/portrait-winner.png) | [Watch](review/portrait.mp4) |
| Landscape · 844 × 390 | [Before](review/landscape-clean.png) · [After](review/landscape-win.png) | [Game](review/landscape-game.png) | [WIND](review/landscape-winner.png) | [Watch](review/landscape.mp4) |

The movies show the local Expo practice game with this GLB behind it. Seed 262 reaches a 1,040 pot and WIND wins with 22 points. The preview gives the rescue a moment before the existing payout overlay obscures the table. This timing is a proposal. The app still needs its skin picker and win signal.

Open `index.html` directly. **Play hand** steps through captured game screens. **Replay win** plays the 1.70 second rescue. Drag the slider to inspect the flip, or tap the captain or egg to restart. **G** toggles the game, **R** rotates the table, **W** replays the win and **Esc** leaves full view. At the river, tap **Raise** to check the alternate layout. The viewer runs locally without an account or network.

## Motion

The captain signals from a cracker raft. The SOS noodles hop in sequence. A separate pasta O flies off the spoon, turns edge-on and becomes a striped life ring. A smiling egg springs through it. The camera, rim, steam, kitchen and ordinary pasta stay still so the pot and the hand remain readable.

| Blender frame | Event |
| --- | --- |
| 1, 39, 78, 117 | Hold the same pose for the deal through the river. |
| 117–158 | The captain jumps and raises the flag. The three noodles answer. |
| 144, 160, 177 | The spoon launches the O. It flips, changes colour and lands as the egg ducks. |
| 180–219 | The egg clears the ring, lands and smiles under the star. |

The GLB has two fixed cameras. Seek `TallHand` or `WideHand` to `(frame - 1) / 60`. Set the corresponding `Layout` clip to 0 for play, 1 for Raise or 2 for sitting out. Rotate by changing scenes at the same frame. For reduced motion show frame 117 during play and frame 219 on a win. The viewer follows the system setting and includes still renders for browsers without WebGL.

## Checks

The baked GLB is 1,554,580 bytes with two 2048 × 2048 atlases, 24,256 unique triangles and 20 draw calls per active scene. It passed the Khronos validator and a fresh Blender import.

| View | Triangles drawn | Lowest Blinds contrast | Closest prop to visible UI |
| --- | ---: | ---: | ---: |
| Portrait | 19,012 | 6.09 to 1 | 5.59 pt |
| Landscape | 18,892 | 6.04 to 1 | 5.83 pt |

The checks compare static prop outlines and the moving meshes at all 103 rescue poses to 23 captured HUDs per orientation. These cover two Classic hands, Wild, Raise, the winning hand, the next deal and sitting out. The masks exclude the turn glow, contact shadows, table surface and faint alpha below 96/255. Contrast uses the opaque Blinds glyphs against the rendered soup. The results apply to those captures.

Chromium and WebKit passed pause, replay, rotation, scrubbing and reduced motion checks on desktop. A physical phone check is pending. After a complete uninterrupted rescue the viewer shows WebGL redraws per second on the current device. The movie frame rate is an encoding setting.

## Rebuild

Run from the repository root with Blender 5.4, Node, the workspace dependencies, Playwright browsers and FFmpeg. The saved Blender scene is self-contained. Only regenerating it from scratch needs the original local studies `art/table-scene-revisions/soup.blend` and `art/table-scene-ideas-2/soup.js`, its sibling `kit.js` and the saved bowl library. These inputs stay outside this PR. Set `WORD_POKER_BOWL` to the saved `cereal-bowl.blend` with `source/bowl.py` beside it. The helper appends the bowl collections locally.

```powershell
$skin = "art/skins/soup-of-the-day"
$blend = "$skin/soup-of-the-day.blend"
# Optional. This replaces the Soup rig from the original study.
blender -b --factory-startup --disable-autoexec art/table-scene-revisions/soup.blend --python-exit-code 1 -P "$skin/source/tureen.py"
# Bake and export from the saved rig.
blender -b --factory-startup --disable-autoexec $blend --python-exit-code 1 -P "$skin/source/bake.py" -- 112
blender -b --factory-startup --disable-autoexec $blend --python-exit-code 1 -P "$skin/source/export.py"
node "$skin/source/pack.mjs"
node "$skin/source/check.mjs"
```

The tools reuse [Hologram table’s camera, GLB writer, renderer and hand clock](../hologram-table/source/). Scratch output goes to `.tmp/sto-1342`. Set `WORD_POKER_CAPTURES` to the offline capture folder for the full geometry checks. Its default is `.tmp/sto-1339`. Keep the standalone preview when rebuilding without fresh captures. It contains the UI plates. Use `pack.mjs --viewer` for control changes alone. Run `film.mjs --stills` for the comparison and loop. The full film build uses captured plates unless `--live` and the original local screencast frames are available.
