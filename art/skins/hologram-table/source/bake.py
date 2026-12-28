"""Bake the metalwork from the two fixed cameras. Floating glass stays real geometry."""

from pathlib import Path
import sys
import bpy

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build import TABLE, WORK, Table, bake_settings, one, label, placements


def socket_parts(dock):
    for ob in dock.children:
        if label(ob) not in ("Prism axis", "Stack axis", "Local glow"):
            yield ob
            yield from ob.children_recursive


def crop(t, side):
    x, y, _ = placements(t.wide)[side]
    # 384 px square, all sides with excess for mip padding. The bigger
    # landscape projectors need a lower point-to-pixel ratio.
    k = 3 if t.wide else 4
    dx = 192 // k
    return max(0, min(x - dx, t.w - 2 * dx)), y - dx - 5, k


def bake(t, samples):
    s = t.scene
    s.frame_set(1)
    render = s.render
    bake_settings(s, samples)
    render.resolution_percentage = 100
    render.use_persistent_data = True
    render.image_settings.file_format = "PNG"
    render.image_settings.color_mode = "RGB"
    render.use_border = False
    render.resolution_x, render.resolution_y = ((2000, 924) if t.wide else (924, 2000))
    docks = [one(s, name) for name in ("Letter projector", "Chip projector")]
    for dock in docks:
        for child in dock.children_recursive:
            child.hide_render = True
    one(s, "Gold chase").hide_render = True
    render.filepath = str(WORK / (t.layout + "-glass.png"))
    bpy.ops.render.render(write_still=True)

    for i, dock in enumerate(docks):
        for ob in socket_parts(dock):
            ob.hide_render = False
        for ob in dock.children:
            if ob.type == "LIGHT":
                ob.hide_render = False
        x, y, k = crop(t, i)
        render.resolution_x, render.resolution_y = t.w * k, t.h * k
        render.use_crop_to_border = render.use_border = True
        # Blender truncates normalized border coordinates to a whole pixel.
        render.border_min_x = (x * k + 0.1) / render.resolution_x
        render.border_max_x = (x * k + 384.1) / render.resolution_x
        render.border_min_y = 1 - (y * k + 383.9) / render.resolution_y
        render.border_max_y = 1 - (y * k - 0.1) / render.resolution_y
        render.filepath = str(WORK / (t.layout + "-socket-" + str(i) + ".png"))
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    assert Path(bpy.data.filepath) == TABLE
    samples = int(sys.argv[-1]) if "--" in sys.argv else 96
    WORK.mkdir(parents=True, exist_ok=True)
    for scene in bpy.data.scenes:
        bpy.context.window.scene = scene
        bake(Table(scene), samples)
