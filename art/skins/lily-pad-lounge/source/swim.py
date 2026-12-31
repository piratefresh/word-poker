"""Put the viewer's sample swim on the two editable Blender rigs. Frame zero is for baking."""
import json
import sys
from pathlib import Path

import bpy
import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from model import stroke_shapes
from pond import TABLE, WORK, Table, one, find, views


def copy_tree(ob, collection, parent=None):
    item = ob.copy()
    item.parent = parent
    collection.objects.link(item)
    for child in ob.children:
        copy_tree(child, collection, item)
    return item


def spine(root):
    """Deform all the original parts together, including the eyes and individual colour patches."""
    rig = next((o for o in root.children if o.type == "LATTICE"), None)
    if rig:
        return list(rig.data.shape_keys.key_blocks)[1:]
    cage = bpy.data.lattices.new("Spine")
    cage.points_u, cage.points_v, cage.points_w = 5, 21, 2
    rig = bpy.data.objects.new("Fin strokes", cage)
    root.users_collection[0].objects.link(rig)
    rig.parent = root
    points = np.array([tuple(p.co) for p in cage.points])
    origin = np.array([0., .25, 0.])
    scale = np.array([2.2, 3.4, 1.2]) / np.ptp(points, axis=0)
    rig.location, rig.scale = origin, scale
    rest, shapes = stroke_shapes(points*scale + origin)
    rig.shape_key_add(name="Basis")
    keys = []
    for name, target in [("Straighten", rest), *shapes.items()]:
        key = rig.shape_key_add(name=name, from_mix=False)
        if keys:
            key.relative_key = keys[0]
            key.slider_min = -1.
        for pt, v in zip(key.data, (target-origin)/scale):
            pt.co = v
        keys.append(key)
    for ob in root.children_recursive:
        if ob.type in ("MESH", "CURVE"):
            ob.modifiers.new("Swimming", "LATTICE").object = rig
    rig.hide_set(True)
    return keys


def preview(scene, other):
    bpy.context.window.scene = scene
    scene.frame_set(0)
    t = Table(scene)
    samples = np.array(json.loads((WORK / (t.layout+"-swim.json")).read_text()))
    fps = scene.render.fps
    scene.frame_end = fps * len(samples) // 30
    scene.use_preview_range = False
    koi = one(scene, "Koi")
    if not find(scene, "Little sunfish"):
        copy_tree(one(other, "Little sunfish"), koi.users_collection[0])
    # The study has an opaque water bed. Lower it along the camera rays to leave
    # room under the leaf for a full-depth swimmer, preserving the projected pattern.
    water = one(scene, "Refracted sunlight")
    factor = (t.eye.z + 1.55) / (t.eye.z + .38)
    for prop in ("location", "scale"):
        water.keyframe_insert(prop, frame=0)
    water.location = t.eye + (water.location - t.eye)*factor
    water.scale *= factor
    for prop in ("location", "scale"):
        water.keyframe_insert(prop, frame=1)
    for actor, path in zip([koi, one(scene, "Little sunfish")], samples.transpose(1, 0, 2)):
        keys = spine(actor)
        path[:, 3] = np.unwrap(path[:, 3])
        actor.keyframe_insert("location", frame=0)
        actor.keyframe_insert("rotation_euler", index=2, frame=0)
        actor.keyframe_insert("scale", frame=0)
        actor.scale = (path[0, 4],)*3
        actor.keyframe_insert("scale", frame=1)
        for key in keys:
            key.value = 0.
            key.keyframe_insert("value", frame=0)
        # Blender interpolates in between the samples. The live table uses the clock directly.
        for i in range(0, len(path), 2):
            frame = 1 + i*fps/30
            x, y, z, angle, _, *weights = path[i]
            actor.location = (x, y, z)
            actor.rotation_euler = (0., 0., angle)
            actor.keyframe_insert("location", frame=frame)
            actor.keyframe_insert("rotation_euler", index=2, frame=frame)
            for key, value in zip(keys, [1., *weights]):
                key.value = float(value)
                key.keyframe_insert("value", frame=frame)
    scene.frame_set(1)
    print(t.layout, fps, "fps,", scene.frame_end, "frames", flush=True)


tall, wide = views()
preview(tall, wide)
preview(wide, tall)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(TABLE), compress=True)
