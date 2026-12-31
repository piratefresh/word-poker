"""Bake the authored clocks to unlit glTF. Keeps the camera and pivot hierarchy."""

from math import sqrt
from pathlib import Path
import sys

import bpy
import numpy as np

sys.dont_write_bytecode = True
SRC = Path(__file__).resolve().parent
HERE = SRC.parent
sys.path.insert(0, str(HERE.parent / "hologram-table/source"))
from glb import Model

model = Model()
model.doc["asset"]["generator"] = "Word Poker / Pinball Orbit"
materials = {}
meshes = {}


def surface(key):
    if key not in materials:
        idx = model.material(key, alpha=key == "Glass")
        materials[key] = idx
        if key != "Glass":
            raw = bpy.data.images[key].packed_file.data
            pic = model.add(
                "images", dict(name=key, mimeType="image/jpeg", bufferView=model.buffer(raw))
            )
            pbr = model.doc["materials"][idx]["pbrMetallicRoughness"]
            pbr["baseColorTexture"] = {"index": model.add("textures", dict(source=pic))}
    return materials[key]


def batch(data):
    if data in meshes:
        return meshes[data]
    key = data.materials[0].name
    verts = np.array([v.co[:] for v in data.vertices])
    colors = np.array([c.color[:] for c in data.color_attributes["Light"].data])
    faces = np.array([tri.vertices[:] for tri in data.loop_triangles])
    uv = None
    if data.uv_layers.active:
        uv = np.zeros((len(verts), 2))
        for loop in data.loops:
            u, v = data.uv_layers.active.data[loop.index].uv
            uv[loop.vertex_index] = (u, 1 - v)
    shapes = {}
    if data.shape_keys:
        for shape in list(data.shape_keys.key_blocks)[1:]:
            shapes[shape.name] = np.array([v.co[:] for v in shape.data])
    meshes[data] = model.mesh(
        data.name, surface(key), verts, faces, uv=uv, rgb=colors, shapes=shapes
    )
    return meshes[data]


def layout(scene, tag):
    bpy.context.window.scene = scene
    scene.frame_set(1)
    root = model.node(tag, rotation=[-sqrt(0.5), 0, 0, sqrt(0.5)])
    model.add("scenes", dict(name=scene.name, nodes=[root]))
    nodes = {}

    def attach(ob):
        if ob is None:
            return root
        if ob not in nodes:
            options = {}
            if ob.type == "CAMERA":
                view = dict(
                    xmag=scene.render.resolution_x / 400,
                    ymag=scene.render.resolution_y / 400,
                    znear=0.1,
                    zfar=60,
                )
                options["camera"] = model.add(
                    "cameras", dict(name=tag + "Camera", type="orthographic", orthographic=view)
                )
            if ob.type == "MESH":
                options["mesh"] = batch(ob.data)
            nodes[ob] = model.node(ob.name, attach(ob.parent), ob.matrix_basis, **options)
        return nodes[ob]

    for ob in scene.objects:
        attach(ob)
    for name, (i, j) in scene["clips"].items():
        clip = model.add("animations", dict(name=tag + name, channels=[], samplers=[]))
        frames = range(i, j + 1)
        times = (np.array(frames) - i) / (1 if name == "Layout" else scene.render.fps)
        tracks = {}
        for ob in nodes:
            if ob.animation_data:
                tracks[ob] = {"translation": [], "rotation": [], "scale": []}
            if ob.type == "MESH" and ob.data.shape_keys:
                tracks.setdefault(ob, {})["weights"] = []
        for f in frames:
            scene.frame_set(f)
            for ob, track in tracks.items():
                if "rotation" in track:
                    pos, q, k = ob.matrix_basis.decompose()
                    track["translation"].append(list(pos))
                    track["rotation"].append([q.x, q.y, q.z, q.w])
                    track["scale"].append(list(k))
                if "weights" in track:
                    track["weights"].append(
                        [k.value for k in list(ob.data.shape_keys.key_blocks)[1:]]
                    )
        for ob, track in tracks.items():
            for kind, data in track.items():
                model.track(clip, nodes[ob], kind, times, data)
        action = model.doc["animations"][clip]
        print(
            action["name"],
            [model.doc["nodes"][c["target"]["node"]]["name"] for c in action["channels"]],
        )
        assert action["channels"]
    draws = [o for o in nodes if o.type == "MESH"]
    print(
        scene.name, len(draws), "draws", sum(len(o.data.loop_triangles) for o in draws), "triangles"
    )
    assert len(draws) <= 20


for scene, tag in [("Portrait", "Tall"), ("Landscape", "Wide")]:
    layout(bpy.data.scenes[scene], tag)
model.save(HERE / "pinball-orbit.glb")
