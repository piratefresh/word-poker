"""Run with blender -b --factory-startup --disable-autoexec -P art/skins/render-results.py.

The Hologram and Sofa studies frame the winners of two captured hands. In the app the
winning seats change, so ResultCard supplies every highlight. Leave the studies intact.
"""
from pathlib import Path

import bpy


SKINS = Path(__file__).resolve().parent


def render(source, marks, poses):
    bpy.ops.wm.open_mainfile(filepath=str(source), use_scripts=False)
    prefs = bpy.context.preferences.addons["cycles"].preferences
    cuda = any(d.type == "CUDA" for d in prefs.get_devices_for_type("CUDA"))
    if cuda:
        prefs.compute_device_type = "CUDA"
        for device in prefs.devices:
            device.use = device.type == "CUDA"

    for scene in bpy.data.scenes:
        bpy.context.window.scene = scene
        orientation = scene.name.split()[0].lower()
        for part in scene.objects:
            if part.animation_data and part.name.split(".")[0] in marks:
                part.animation_data_clear()
                part.hide_render = True

        scene.cycles.device = "GPU" if cuda else "CPU"
        scene.render.image_settings.file_format = "WEBP"
        scene.render.image_settings.quality = 90
        for frame, name in poses:
            scene.frame_set(frame)
            scene.render.filepath = str(source.parent / "results" / f"{orientation}-{name}.webp")
            bpy.ops.render.render(write_still=True)


render(SKINS / "hologram-table/hologram-results.blend", {"Inlay"},
       [(117, "live-loss"), (219, "live-win")])
# Both outcomes use the same parked vacuum once the example seat outlines are gone.
render(SKINS / "under-the-sofa/sofa-results.blend", {"Winner", "Four points"}, [(219, "live")])
