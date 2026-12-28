"""Bake the page from each game camera and UV-bake one reusable set of pop-ups."""

from math import radians
from pathlib import Path
import sys
import bpy
import numpy as np
from mathutils import Matrix

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build import WORK, BOOK, POSES, Table, bake_settings, find, numbered, one


def under(o):
    return {o, *o.children_recursive}


def right_bank(s):
    right = set()
    for o in find(s, "Folded snow"):
        if o.location.x > 0:
            right.update(under(o))
    for o in find(s, "Cut bank") + find(s, "Snow print"):
        if (o.matrix_world @ o.data.vertices[0].co).x > 0:
            right.add(o)
    return right


def banks(s):
    return set(
        find(s, "Cut bank")
        + find(s, "Snow print")
        + [
            child
            for ob in find(s, "Folded snow")
            for child in ob.children_recursive
            if child.type == "MESH"
        ]
    )


def book(t, samples):
    s = t.scene
    s.frame_set(1)
    for c in s.collection.children:
        if c.name.startswith(("03", "04", "05", "06")):
            c.hide_render = True
    bake_settings(s, samples)
    s.render.resolution_x, s.render.resolution_y = (1866, 862) if t.wide else (862, 1866)
    s.render.resolution_percentage = 100
    s.render.use_persistent_data = True
    # The eastern bank tucks in for Raise in both views. The tall view needs
    # both edges free for the app's translucent "Sitting out this hand" panel.
    for key in ("wing", "book"):
        if key == "book":
            for o in right_bank(s) if t.wide else banks(s):
                o.hide_render = True
            # Leave a horizontal strip for the western pop-up. Keep the page above 2x.
            if not t.wide:
                s.render.resolution_x, s.render.resolution_y = 840, 1818
        s.render.filepath = str(WORK / (t.layout + "-" + key + ".png"))
        bpy.ops.render.render(write_still=True)


def parts(s):
    arm = numbered(s, "Twig")[1]
    flag = next(o for o in find(s, "Flag") if o.type == "EMPTY")
    tree = one(s, "The big spruce")
    emitters = set()
    for ob in find(s, "Light") + find(s, "Glint") + find(s, "Star hinge"):
        if ob in tree.children_recursive:
            emitters.update(under(ob))
    firs = numbered(s, "Evergreen")
    pieces = {
        "Pine": firs[0],
        "Frost": firs[1],
        "Snowman": one(s, "Snowman"),
        "Wave": arm,
        "PostOffice": one(s, "Cottage"),
        "Bakery": one(s, "Cottage · neighbour"),
        "Letters": one(s, "Letters"),
        "Flag": flag,
        "Tree": tree,
    }
    subsets = {"Snowman": under(arm), "Letters": under(flag), "Tree": emitters}
    return {
        k: (p, sorted(under(p) - subsets.get(k, set()), key=lambda o: o.name)) for k, p in pieces.items()
    }


def surface(s, parts):
    """Assemble one UV receiver. Retain each sculpt's generated coordinates for the grain."""
    vertices, faces, indices, normals, paint, materials, owners = [], [], [], [], [], [], []
    dg = bpy.context.evaluated_depsgraph_get()
    for k, (name, (pivot, objects)) in enumerate(parts.items()):
        for ob in objects:
            if ob.type not in {"MESH", "CURVE"}:
                continue
            obj = ob.evaluated_get(dg)
            mesh = obj.to_mesh()
            mat = obj.matrix_world
            normal = mat.to_3x3().inverted().transposed()
            p = np.array([tuple(v.co) for v in mesh.vertices])
            offset = len(vertices)
            vertices.extend([mat @ v.co for v in mesh.vertices])
            owners.extend([k] * len(mesh.vertices))
            paint.extend(((p - p.min(0)) / np.maximum(1e-5, np.ptp(p, axis=0))).tolist())
            normals.extend([(normal @ cn.vector).normalized() for cn in mesh.corner_normals])
            for poly in mesh.polygons:
                ids = tuple(offset + i for i in poly.vertices)
                mirror = mat.to_3x3().determinant() < 0
                faces.append(ids[::-1] if mirror else ids)
                if mirror:
                    start = poly.loop_start + len(normals) - len(mesh.loops)
                    normals[start : start + len(ids)] = normals[start : start + len(ids)][::-1]
                m = mesh.materials[poly.material_index]
                if m not in materials:
                    materials.append(m)
                indices.append(materials.index(m))
            obj.to_mesh_clear()
            ob.hide_render = True
    receiver = bpy.data.meshes.new("Village")
    receiver.from_pydata(vertices, [], faces)
    receiver.update()
    receiver.shade_smooth()
    receiver.normals_split_custom_set(normals)
    receiver.attributes.new("Part", "INT", "POINT").data.foreach_set(
        "value", np.array(owners, dtype=np.int32)
    )
    receiver.attributes.new("Local", "FLOAT_VECTOR", "POINT").data.foreach_set(
        "vector", np.array(paint, dtype=np.float32).ravel()
    )
    for m in materials:
        shader = m.copy()
        tree = shader.node_tree
        for node in list(tree.nodes):
            if node.type != "TEX_COORD":
                continue
            attr = tree.nodes.new("ShaderNodeAttribute")
            attr.attribute_name = "Local"
            for link in list(node.outputs["Generated"].links):
                tree.links.new(attr.outputs["Vector"], link.to_socket)
        receiver.materials.append(shader)
    receiver.polygons.foreach_set("material_index", np.array(indices, dtype=np.int32))
    ob = bpy.data.objects.new("Village", receiver)
    s.collection.objects.link(ob)
    return ob


def unwrap(obj, w, h):
    me = obj.data
    image = bpy.data.images.new("Folded paper", w, h, alpha=False, float_buffer=True)
    for material in me.materials:
        nodes = material.node_tree.nodes
        dst = nodes.new("ShaderNodeTexImage")
        dst.image = image
        nodes.active = dst
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    me.uv_layers.new(name="UVMap")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(
        angle_limit=radians(65),
        island_margin=0,
        area_weight=0.15,
        correct_aspect=False,
        scale_to_bounds=False,
    )
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, margin_method="FRACTION", margin=0.00215, shape_method="CONVEX")
    bpy.ops.object.mode_set(mode="OBJECT")
    return image


def props(s, samples):
    s.frame_set(POSES[-2])
    pieces = parts(s)
    keep = {v for _, objects in pieces.values() for v in objects}
    for obj in s.objects:
        if (
            obj.type in {"MESH", "CURVE", "LIGHT"}
            and obj not in keep
            and not obj.users_collection[0].name.endswith("Camera and light")
        ):
            obj.hide_render = True
        for mod in obj.modifiers:
            if mod.type == "BEVEL":
                mod.segments = 1
    # Spread out each leaf for baking without lighting another leaf's back.
    for name, pos in {
        "Pine": (-3, 2, 0.2),
        "Frost": (-1.2, 2, 0.2),
        "Snowman": (-2, -3, 0.2),
        "PostOffice": (2, -2, 0.2),
        "Bakery": (2, 1, 0.2),
        "Letters": (0.3, -4, 0.2),
        "Tree": (-1, -1, 0.2),
    }.items():
        pivot = pieces[name][0]
        pivot.animation_data_clear()
        pivot.location = pos
        pivot.scale = (0.88,) * 3
    bpy.context.view_layer.update()
    ob = surface(s, pieces)
    mesh = ob.data
    bake_settings(s, samples)
    print("UNWRAP", len(mesh.vertices), len(mesh.loop_triangles), flush=True)
    image = unwrap(ob, 2048, 2048)
    print("LIGHT", len(mesh.loops), len(mesh.materials), flush=True)
    # Record the merged geometry once, re-used by both views. UV and position per corner.
    owners = np.array([v.value for v in mesh.attributes["Part"].data])
    uv = mesh.uv_layers.active.data
    data = {}
    for k, (name, (pivot, _)) in enumerate(pieces.items()):
        inv = pivot.matrix_world.inverted() if pivot else Matrix.Identity(4)
        pos = [inv @ v.co for v in mesh.vertices]
        buf = []
        for tri in mesh.loop_triangles:
            if owners[tri.vertices[0]] != k:
                continue
            for vi, li in zip(tri.vertices, tri.loops):
                buf.append((*pos[vi], *uv[li].uv))
        data[name] = np.asarray(buf, np.float32)
    np.savez(WORK / "village.npz", **data)
    s.cycles.use_denoising = False
    s.cycles.use_adaptive_sampling = False
    s.render.bake.margin = 3
    s.render.bake.use_clear = True
    s.render.bake.margin_type = "EXTEND"
    bpy.ops.object.bake(
        type="COMBINED", pass_filter={"EMIT", "DIRECT", "INDIRECT", "COLOR", "DIFFUSE", "GLOSSY"}
    )
    s.render.image_settings.file_format = "PNG"
    s.render.image_settings.color_mode = "RGB"
    image.save_render(str(WORK / "props.png"), scene=s)
    print("BAKED", WORK / "props.png", flush=True)


if __name__ == "__main__":
    assert Path(bpy.data.filepath) == BOOK
    WORK.mkdir(parents=True, exist_ok=True)
    mode, quality = sys.argv[sys.argv.index("--") + 1 :]
    assert mode in {"book", "props"}
    for scene in bpy.data.scenes:
        bpy.context.window.scene = scene
        t = Table(scene)
        if mode == "book":
            book(t, int(quality))
        if mode == "props" and not t.wide:
            props(scene, int(quality))
