"""STO-1342. Run on the supplied soup.blend. All edits stay in the new scene."""
from pathlib import Path
from math import cos, sin, tau
import json
import os
import subprocess
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector

sys.dont_write_bytecode = True
SOURCE = Path(__file__).resolve().parent
HERE = SOURCE.parent
ROOT = HERE.parents[2]
WORK = Path(os.environ.get("WORD_POKER_ART_WORK", ROOT / ".tmp/sto-1342"))
TABLE = HERE / "soup-of-the-day.blend"

# The other table tools already know the two gallery cameras and the mobile GLB format.
sys.path[:0] = [str(SOURCE), str(HERE.parent / "hologram-table/source")]
from build import Table, color, material, label, one, find, remove_tree, key


def group(name, collection, parent=None):
    obj = bpy.data.objects.new(name, None)
    collection.objects.link(obj)
    obj.parent = parent
    return obj


def children(parent, name):
    return [ob for ob in parent.children if label(ob) == name]


def painted(parent, data, paint):
    data.materials.append(paint)
    ob = bpy.data.objects.new(data.name, data)
    parent.users_collection[0].objects.link(ob)
    ob.parent = parent
    return ob


def mesh(parent, name, points, faces, paint):
    data = bpy.data.meshes.new(name)
    data.from_pydata(points, [], faces)
    data.update()
    return painted(parent, data, paint)


def line(parent, name, points, radius, paint, cyclic=False):
    data = bpy.data.curves.new(name, "CURVE")
    data.dimensions = "3D"
    data.bevel_depth = radius
    data.bevel_resolution = 1
    path = data.splines.new("POLY")
    path.points.add(len(points) - 1)
    for vertex, xyz in zip(path.points, points):
        vertex.co = (*xyz, 1)
    path.use_cyclic_u = cyclic
    return painted(parent, data, paint)


def roots(scene, name):
    return sorted((o for o in find(scene, name) if not o.parent), key=lambda o: o.name)


def shade(mat, rgb, gloss, light):
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = gloss
    bsdf.inputs["Emission Color"].default_value = color(rgb)
    bsdf.inputs["Emission Strength"].default_value = light


def palette():
    paints = bpy.data.materials
    broth = paints["Garden peas"]
    nodes = broth.node_tree.nodes
    # The study has two broad cream spirals. Let the yellow-green appear near the outer turns.
    a, b = nodes["Color Ramp"].color_ramp.elements
    a.color, b.color = color("294722"), color("649129")
    nodes["Noise Texture"].inputs["Scale"].default_value = 4.9
    mid, edge = nodes["Color Ramp.001"].color_ramp.elements
    mid.color, edge.color = (0.32, 0.405, 0.36, 1), (0.91, 1.0, 0.94, 1)
    mid.position, edge.position = 0.187, 0.44
    for k in (3, 5):
        stops = nodes[f"Color Ramp.{k:03}"].color_ramp.elements
        stops[0].position, stops[1].position, stops[2].position = 0.154, 0.338, 0.468
    nodes["Mix (Legacy).001"].inputs[2].default_value = color("749825")
    nodes["Mix (Legacy).002"].inputs[2].default_value = color("acc143")
    nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = 0.067
    shade(broth, "4e7019", 0.42, 0.041)
    shade(paints["Paprika"], "ef5912", 0.24, 0.14)
    shade(paints["Pomegranate wood"], "b55d2e", 0.42, 0.59)
    shade(paints["Pigment · 55809a"], "6996cb", 0.29, 0.4)
    shade(paints["Pigment · ff791d"], "ff7720", 0.32, 0.25)
    shade(paints["Egg noodles"], "ffc04b", 0.32, 0.14)
    for name in ("392150", "46295b", "563567"):
        shade(paints["Pigment · " + name], name, 0.76, 0.29)
    return {
        "Blue glaze": paints["Paprika"], "Cocoa": broth,
        **{"Pigment · " + old: paints["Pigment · " + new] for old, new in [
            ("70d4f2", "ff944e"), ("b2f5f2", "ffe799"), ("173557", "922235"),
            ("8f492c", "739229"), ("da8c52", "c3ba48"), ("ffe2a2", "fbf397"),
        ]},
    }


def broth_texture(t, dish):
    """Tiny oil beads, with broken highlights rather than a second printed pattern."""
    pool = next(p for p in dish.children if label(p) == "Satin pool")
    broth = pool.data.materials[0].copy()
    broth.name = "Split pea • " + t.layout
    pool.data.materials[0] = broth
    tree = broth.node_tree
    nodes = tree.nodes
    surface = nodes["Principled BSDF"].inputs["Base Color"]
    tint = surface.links[0].from_socket
    xy = nodes.new("ShaderNodeVectorMath")
    xy.operation = "MULTIPLY"
    xy.inputs[1].default_value = (1.94, 1, 1) if t.wide else (1, 1.94, 1)
    tree.links.new(nodes["Texture Coordinate"].outputs["Generated"], xy.inputs[0])
    beads = nodes.new("ShaderNodeTexVoronoi")
    beads.voronoi_dimensions = "2D"
    beads.inputs["Scale"].default_value = 17.5 if t.wide else 16
    tree.links.new(xy.outputs[0], beads.inputs["Vector"])
    rim = nodes.new("ShaderNodeValToRGB")
    tree.links.new(beads.outputs["Distance"], rim.inputs[0])
    ramp = rim.color_ramp
    ramp.elements[1].position = 0.168
    ramp.elements[0].color = color("b8d547")
    ramp.elements[1].color = (0, 0, 0, 0)
    for d, rgb in [(0.069, "7eac21"), (0.104, "344f0e"), (0.122, "bbce59")]:
        ramp.elements.new(d).color = color(rgb)
    amount = nodes.new("ShaderNodeMath")
    amount.operation = "MULTIPLY"
    tree.links.new(rim.outputs["Alpha"], amount.inputs[0])
    picker = nodes.new("ShaderNodeMapRange")
    picker.inputs["From Min"].default_value = 0.47
    picker.inputs["From Max"].default_value = 0.85
    picker.inputs["To Max"].default_value = 0.244
    tree.links.new(beads.outputs["Color"], picker.inputs[0])
    border = nodes.new("ShaderNodeMapRange")
    border.inputs["From Min"].default_value = 0.202
    border.inputs["From Max"].default_value = 0.397
    border.inputs["To Min"].default_value = 0.014
    tree.links.new(nodes["Vector Math.003"].outputs["Value"], border.inputs[0])
    flecks = nodes.new("ShaderNodeMath")
    flecks.operation = "MULTIPLY"
    tree.links.new(border.outputs[0], flecks.inputs[0])
    tree.links.new(picker.outputs[0], flecks.inputs[1])
    tree.links.new(flecks.outputs[0], amount.inputs[1])
    border.location = (-512, -1520)
    flecks.location = (-310, -1520)
    mix = nodes.new("ShaderNodeMixRGB")
    tree.links.new(amount.outputs[0], mix.inputs[0])
    tree.links.new(tint, mix.inputs[1])
    tree.links.new(rim.outputs[0], mix.inputs[2])
    tree.links.new(mix.outputs[0], surface)
    for i, node in enumerate([xy, beads, picker, rim, amount, mix]):
        node.location = (-1140 + i*215, -1140 if i != 2 else -1670)
    if not t.wide:
        # In portrait Blinds sits higher on the lit side of the pool.
        mid = nodes["Color Ramp.001"].color_ramp.elements[0]
        mid.color = (0.195, 0.237, 0.255, 1)
        mid.position = 0.22
        for k in (3, 5):
            nodes[f"Color Ramp.{k:03}"].color_ramp.elements[0].position = 0.196


def serve(t, colours, library):
    import bowl
    s = t.scene
    original = one(s, "Shared bowl")
    # The handles belong to the tureen. Everything between them comes from the dish library.
    handles = children(original, "Loop handle")
    for handle in handles:
        handle.parent = None
    remove_tree(original)
    shell = bowl.append(s, t.wide, colours, library)
    shell.scale = (1, 0.967, 1) if t.wide else (0.962, 0.911, 1)
    shell.location = (0, 0.085 if t.wide else -1.447, 0)
    shell["Source"] = bowl.collection_name(t.wide)
    for handle in handles:
        handle.parent = shell
        if not t.wide:
            side = 1 if handle.location.x > 0 else -1
            handle.location = (side*2.73, 5.61, -0.113)
            handle.rotation_euler.z = 0.647 if side == 1 else 2.495
            handle.scale = (1.08, 1, 1)
    # Clear the unused chocolate and blue slot defaults so the appended scene is self-contained.
    for ob in shell.children:
        for slot in ob.material_slots:
            paint = slot.material
            slot.link = "DATA"
            slot.material = paint
    broth_texture(t, shell)
    # Keep some evening light on the collar and the pitcher behind the players.
    layers = s.compositing_node_group.nodes
    layers["Color Ramp.001"].color_ramp.elements[-1].color = (0.545, 0.505, 0.641, 1)
    layers["Color Ramp.002"].color_ramp.elements[-1].color = (0.52, 0.52, 0.56, 1)
    for o in s.objects:
        if o.type == "LIGHT":
            o.data.energy *= 1.09


def static(t, obj, x, y, w, h, z=0.02):
    """Fit the full silhouette of a kitchen prop in the fixed phone camera."""
    obj.location = t.point(x, y, z)
    obj.scale = (1,) * 3
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    local = obj.matrix_world.inverted()
    points = []
    for part in [obj, *obj.children_recursive]:
        if part.type not in ("MESH", "CURVE"):
            continue
        item = part.evaluated_get(deps)
        surface = item.to_mesh()
        matrix = local @ item.matrix_world
        points.extend(matrix @ vertex.co for vertex in surface.vertices)
        item.to_mesh_clear()
    # Reproject after each correction because the near edge is closer to the camera.
    for _ in range(4):
        matrix = Matrix.LocRotScale(obj.location, obj.rotation_euler, obj.scale)
        u, v = zip(*(t.screen(matrix @ p) for p in points))
        obj.scale *= min(w / (max(u) - min(u)), h / (max(v) - min(v)))
        a, b = t.screen(obj.location)
        obj.location = t.point(a + x - (max(u) + min(u))/2, b + y - (max(v) + min(v))/2, z)
    obj["Kitchen"] = True


def kitchen(t):
    s = t.scene
    pepper = one(s, "Pepper mill")
    brass = material("Burnished mill fittings", "df9444", 0.48, 0.56)
    for i, (r, z) in enumerate([(0.56, -1.47), (0.533, -1.022), (0.474, 0.472)]):
        line(pepper, "Brass binding", [(r*cos(a*tau/32), r*sin(a*tau/32)-0.484, z)
                                       for a in range(32)], 0.045 if i else 0.054, brass, True)
    children(pepper, "Top button")[0].data.materials[0] = brass
    pepper.rotation_euler.z = 1.16 if t.wide else 0.27
    jug = one(s, "Jug")
    cream = material("Pitcher slip", "ffe7b0", 0.02, 0.27)
    for radius, z in [(0.65, 1.7), (0.585, 1.294), (0.622, 1.25)]:
        line(jug, "Hand painted stripe", [(radius*cos(a*tau/36), radius*sin(a*tau/36), z)
                                          for a in range(36)], 0.031, cream, True)
    jug.rotation_euler = (-0.31, 0.04, -0.28)
    items = [pepper, jug, *roots(s, "Tomato"), one(s, "Loaf")]
    layouts = [
        (324, 19, 66, 34), (518, 17, 46, 38), (183, 33, 34, 38),
        (659, 27, 36, 36), (744, 19, 59, 45),
    ] if t.wide else [
        (137, 104, 34, 65), (259, 104, 39, 59), (24, 85, 37, 39),
        (374, 124, 27, 33), (365, 70, 43, 35),
    ]
    for ob, pose in zip(items, layouts):
        static(t, ob, *pose, -1.51)
    steam = [(57, 123, 12, 71), (193, 95, 11, 67), (83, 104, 10, 63)] if t.wide else [
        (17, 222, 12, 65), (364, 228, 11, 64), (379, 210, 10, 55)]
    for ob, pose in zip(roots(s, "Wisp"), steam):
        static(t, ob, *pose, 0.42)


def orb(parent, name, pos, size, paint):
    b = bmesh.new()
    bmesh.ops.create_uvsphere(b, u_segments=10, v_segments=6, radius=1)
    data = bpy.data.meshes.new(name)
    b.to_mesh(data)
    b.free()
    for f in data.polygons:
        f.use_smooth = True
    ob = painted(parent, data, paint)
    ob.location, ob.scale = pos, size
    return ob


def alphabet(t, paths, collection):
    # These are the actual centre lines used by soup.js's noodle() in the round-two kit.
    pieces = [
        ("A", 243, 151, 31, 0.36), ("Z", 578, 157, 31, -0.43),
        ("W", 574, 198, 25, 0.17), ("U", 212, 289, 26, -0.48), ("P", 155, 297, 25, -0.36), ("M", 724, 176, 24, -0.32),
    ] if t.wide else [
        ("A", 53, 483, 27, -0.33), ("Z", 38, 521, 22, 0.4),
        ("P", 79, 365, 22, 0.49), ("W", 51, 684, 23, 0.29),
        ("U", 280, 493, 24, 0.42),
    ]
    paint = bpy.data.materials["Egg noodles"]
    for letter, x, y, size, angle in pieces:
        root = group("Pasta · " + letter, collection)
        for path in paths[letter]:
            r = 0.124
            pts = [(a - 0.45, b - 0.5, 0) for a, b in path]
            segments = [pts] if len(pts) > 10 else zip(pts, pts[1:])
            for segment in segments:
                curve = line(root, "Semolina", list(segment), r, paint)
                curve.data.bevel_resolution = 3
            for p in ([pts[0], pts[-1]] if len(pts) > 10 else pts):
                orb(root, "Rounded tip", p, (r, r, r), paint)
        root.rotation_euler = (0.075, 0.11, angle)
        static(t, root, x, y, size, size, size / 605)


def garnish(t, paths):
    s = t.scene
    pieces = roots(s, "Garnish")
    collection = pieces[0].users_collection[0]
    for tag in ("Bubble", "Sparkle", "Ripple"):
        for o in roots(s, tag):
            remove_tree(o)
    # Fit the supper around the actual Classic and Wild masks. The middle is for the player.
    layouts = [
        (204, 138, 28), (104, 277, 19), (596, 132, 26), (186, 309, 22),
        (224, 183, 24), (106, 203, 16), (552, 184, 18),
    ] if t.wide else [
        (69, 527, 29), (76, 392, 14), (292, 388, 18), (84, 329, 15),
        (54, 659, 20), (27, 467, 15), (303, 327, 13),
    ]
    for ob, (x, y, size) in zip(pieces, layouts):
        static(t, ob, x, y, size, size)
    layouts = [
        (172, 102, 26), (254, 179, 26), (603, 166, 25), (546, 200, 23),
        (169, 287, 34), (234, 133, 22),
    ] if t.wide else [
        (57, 501, 28), (84, 348, 19), (298, 367, 17), (45, 662, 28),
        (74, 720, 22), (30, 377, 19),
    ]
    for ob, (x, y, size) in zip(roots(s, "Swirl"), layouts):
        static(t, ob, x, y, size, size, 0.012)
    leaves = [(222, 204, 21), (134, 282, 20), (615, 178, 21)] if t.wide else [
        (294, 456, 24), (33, 494, 15), (41, 654, 15)]
    for ob, (x, y, size) in zip(roots(s, "Basil"), leaves):
        static(t, ob, x, y, size, size)
    if not t.wide:
        def clone(src, parent=None):
            copy = src.copy()
            copy.parent = parent
            collection.objects.link(copy)
            for child in list(src.children):
                clone(child, copy)
            return copy
        for sample, x, y, size in [
            (pieces[4], 278, 418, 24), (pieces[2], 288, 531, 22),
            (roots(s, "Swirl")[0], 285, 475, 23), (pieces[1], 347, 533, 21),
        ]:
            static(t, clone(sample), x, y, size, size)
    alphabet(t, paths, collection)
    bubble = material("Pea froth", "a2bc35", 0.11, 0.1)
    glint = material("Window reflection", "fff9cc", 0, 0.54)
    clusters = [
        (179, 207, 3.2), (256, 141, 2.9), (207, 279, 4.6), (85, 203, 4.4),
        (123, 219, 3.1), (592, 185, 3.6), (569, 132, 3.4), (622, 168, 3.3), (711, 160, 3.8),
    ] if t.wide else [
        (24, 379, 3.1), (68, 465, 2.5), (38, 468, 2.7), (31, 538, 2.1),
        (76, 505, 2.8), (294, 333, 2.3), (78, 338, 1.9), (55, 702, 3.3), (296, 512, 3.2), (300, 445, 2.7),
    ]
    for x, y, size in clusters:
        g = group("Foam", collection)
        g["Kitchen"] = True
        g.location = t.point(x, y, 0.004)
        g.scale = ((t.point(x + size, y) - t.point(x, y)).length,) * 3
        for u, v, r in [(0, 0, 1), (1.5, 0.9, 0.5), (1.8, -0.3, 0.36)]:
            orb(g, "Simmer", (u, v, 0), (r, r, r*0.79), bubble)
            orb(g, "Reflection", (u - 0.34*r, v + 0.24*r, 0.71*r), (0.23*r, 0.16*r, 0.13*r), glint)

    # The Raise and spectator panels occupy these strips of water.
    for ob in s.objects:
        if ob.get("Kitchen"):
            x, y = t.screen(ob.location)
            if (not t.wide and (473 <= y <= 550 or (x > 250 and 405 < y < 550))) or (
                t.wide and x > 710 and 148 <= y <= 194
            ):
                ob["Extra"] = True


def main():
    assert Path(bpy.data.filepath).name == "soup.blend"
    from rescue import animate
    library = Path(os.environ["WORD_POKER_BOWL"]).resolve()
    sys.path.insert(0, str(library.parent / "source"))
    paths = json.loads(subprocess.check_output([
        "node", "--input-type=module", "-e",
        "import {LETTERS} from './art/table-scene-ideas-2/kit.js';console.log(JSON.stringify(LETTERS))"
    ], cwd=ROOT))
    WORK.mkdir(parents=True, exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0
    colours = palette()
    for scene in list(bpy.data.scenes):
        bpy.context.window.scene = scene
        scene.frame_set(1)
        scene.render.fps = 60
        scene.frame_start, scene.frame_end = 1, 219
        for ob in scene.objects:
            ob.animation_data_clear()
        t = Table(scene)
        serve(t, colours, library)
        kitchen(t)
        garnish(t, paths)
        animate(t)
        scene.frame_set(1)
        scene.render.filepath = "//review/" + t.layout + "-"
    bpy.context.window.scene = min(bpy.data.scenes, key=lambda s: s.render.resolution_x)
    bpy.ops.wm.save_as_mainfile(filepath=str(TABLE), compress=True, relative_remap=False)


if __name__ == "__main__":
    main()
