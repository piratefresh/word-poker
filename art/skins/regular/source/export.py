"""Export the two fixed views. Bake static draw batches, preserve all moving pivots."""

import sys
from math import atan, sqrt
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix

sys.dont_write_bytecode = True
SOURCE = Path(__file__).resolve().parent
HERE = SOURCE.parent
sys.path[:0] = [str(SOURCE), str(HERE.parent / "hologram-table/source")]
from glb import Model
from motion import END, FPS, HAND_END, LAST, REST, START, STREETS


def materials(model):
    ids = {}
    for key in ("Walnut", "Enamel", "Glass"):
        transparent = key == "Glass"
        i = model.material(key, alpha=transparent)
        ids[key] = i
        if not transparent:
            raw = bpy.data.images[key].packed_file.data
            img = model.add(
                "images", dict(name=key, mimeType="image/jpeg", bufferView=model.buffer(raw))
            )
            pbr = model.doc["materials"][i]["pbrMetallicRoughness"]
            pbr["baseColorTexture"] = {"index": model.add("textures", dict(source=img))}
    return ids


def geometry(model, ids, name, objects, world=False):
    # Keep split UVs and leave the non-uniform scale of the rig on the parent.
    materials = {o.data.materials[0].name for o in objects}
    assert len(materials) == 1
    mat = materials.pop()
    vertices = []
    ranges = {}
    targets = []
    for ob in objects:
        data = ob.data
        xform = ob.matrix_world if world else Matrix.Identity(4)
        tex = data.uv_layers.active
        lamp = data.color_attributes["Light"]
        points = [tuple(xform @ v.co) for v in data.vertices]
        colors = [tuple(c.color) for c in lamp.data]
        if data.shape_keys:
            assert len(objects) == 1 and not world
            targets = list(data.shape_keys.key_blocks)[1:]
            points = [
                (*pt, *(x for shape in targets for x in shape.data[i].co))
                for i, pt in enumerate(points)
            ]
        start = len(vertices) // 3
        for tri in data.loop_triangles:
            for v, j in zip(tri.vertices, tri.loops):
                uv = tex.data[j].uv if tex else (0, 1)
                vertices.append((*points[v][:3], uv[0], 1 - uv[1], *colors[v], *points[v][3:]))
        ranges[ob.name[4:]] = [start, len(vertices) // 3 - start]
    values, ix = np.unique(np.asarray(vertices, dtype=np.float32), axis=0, return_inverse=True)
    mesh = model.mesh(
        name,
        ids[mat],
        values[:, :3],
        ix,
        uv=values[:, 3:5] if mat != "Glass" else None,
        rgb=values[:, 5:9],
        shapes={key.name: values[:, 9 + 3 * i : 12 + 3 * i] for i, key in enumerate(targets)},
    )
    if world:
        model.doc["meshes"][mesh]["extras"] = {"parts": ranges}
    return mesh


def local_pose(ob):
    # Use the authored local transforms directly. Inverting a parent's
    # subpixel off-state to recover them loses precision at the preflop cut.
    return ob.matrix_parent_inverse @ ob.matrix_basis


def animation(model, scene, actors, prefix):
    for name, frames in [
        ("Idle", range(1, LAST + 1, 4)),
        ("Hand", range(1, HAND_END + 1)),
        ("Win", range(START, END + 1)),
        ("Layout", (1, REST + 1, REST + 2)),
    ]:
        nodes = [ob for ob in actors if ob.get("clock") == name]
        if not nodes:
            continue
        clip = model.add("animations", dict(name=prefix + name, channels=[], samplers=[]))
        if name == "Hand":
            model.doc["animations"][clip]["extras"] = {"seconds": STREETS}
        times = np.arange(3, dtype=float) if name == "Layout" else (np.array(frames) - frames[0]) / FPS
        tracks = {ob: {"translation": [], "rotation": [], "scale": []} for ob in nodes}
        for ob in nodes:
            if ob.type == "MESH" and ob.data.shape_keys:
                tracks[ob]["weights"] = []
        for frame in frames:
            scene.frame_set(frame)
            for ob in nodes:
                if "weights" in tracks[ob]:
                    tracks[ob]["weights"].append(
                        [k.value for k in list(ob.data.shape_keys.key_blocks)[1:]]
                    )
                p, q, s = local_pose(ob).decompose()
                tracks[ob]["translation"].append(list(p))
                tracks[ob]["rotation"].append([q.x, q.y, q.z, q.w])
                tracks[ob]["scale"].append(list(s))
        for ob in nodes:
            for key, values in tracks[ob].items():
                model.track(clip, actors[ob], key, times, values)
        if name == "Layout":
            for sampler in model.doc["animations"][clip]["samplers"]:
                sampler["interpolation"] = "STEP"
    scene.frame_set(1)


def layout(model, scene, ids, cache):
    bpy.context.window.scene = scene
    scene.frame_set(1)
    p = "Tall" if scene.name == "Portrait" else "Wide"
    root = model.node(p, rotation=[-sqrt(0.5), 0, 0, sqrt(0.5)])
    model.add("scenes", dict(name=scene.name, nodes=[root]))
    cam = scene.camera
    aspect = scene.render.resolution_x / scene.render.resolution_y
    yfov = 2 * atan(0.5 * cam.data.sensor_height / cam.data.lens)
    perspective = dict(aspectRatio=aspect, yfov=yfov, znear=0.1, zfar=90)
    camera = model.add("cameras", dict(name=p + "Camera", type="perspective", perspective=perspective))
    model.node(p + "Camera", root, cam.matrix_world, camera=camera)

    actors = {}
    batch = {"Room": []}

    # Batch the textured tabletop separately from the vertex-lit tavern. Deck
    # carries the impulse and also supports the moving jug.
    deck = scene.objects[p + "Deck"]

    def movable(ob):
        return ob != deck and (ob.get("clock") or (ob.parent and movable(ob.parent)))

    def attach(ob):
        if ob is None:
            return root
        if ob in actors:
            return actors[ob]
        props = {}
        if ob.type == "MESH":
            key = ob.data.name
            if key not in cache:
                cache[key] = geometry(model, ids, key, [ob])
            props["mesh"] = cache[key]
        actors[ob] = model.node(ob.name, attach(ob.parent), local_pose(ob), **props)
        return actors[ob]

    for ob in scene.objects:
        if ob.type != "MESH":
            continue
        mat = ob.data.materials[0].name
        if not movable(ob) and mat == "Walnut":
            batch["Room"].append(ob)
        else:
            attach(ob)
    for name, parts in batch.items():
        mesh = geometry(model, ids, p + name, parts, True)
        model.node(p + name, attach(deck), mesh=mesh)
    animation(model, scene, actors, p)
    meshes = [o for o in scene.objects if o.type == "MESH"]
    count = sum(len(o.data.loop_triangles) for o in meshes)
    calls = len(meshes) - sum(len(lst) - 1 for lst in batch.values())
    print(p, count, "triangles", calls, "batches")


def export():
    model = Model()
    model.doc["asset"]["generator"] = "Word Poker / Regular"
    ids = materials(model)
    cache = {}
    for key in ("Portrait", "Landscape"):
        layout(model, bpy.data.scenes[key], ids, cache)
    model.save(HERE / "regular.glb")


if __name__ == "__main__":
    export()
