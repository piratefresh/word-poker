"""Author a separate STO-1338 edition of the revision, in memory, from the supplied Blender file."""

from pathlib import Path
import math
import sys
import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parents[1]
WORK = HERE.parents[2] / ".tmp" / "sto-1338"
sys.path.insert(0, str(HERE / "source"))
sys.dont_write_bytecode = True
from math import sin, cos, pi, tau

POSES = (1, 39, 78, 117, 219)
BOOK = HERE / "winter-pop-up-book.blend"


def find(scene, name):
    return [o for o in scene.objects if o.name.split(".")[0] == name]


def one(scene, name):
    [item] = find(scene, name)
    return item


def color(rgb):
    return tuple((int(rgb[k : k + 2], 16) / 255) ** 2.2 for k in (0, 2, 4)) + (1,)


def finish(ob, rgb, roughness=0.68, metal=0.03):
    m = ob.active_material.copy()
    m.name = "Night watch · " + ob.name
    m.diffuse_color = color(rgb)
    shader = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    socket = shader.inputs["Base Color"]
    for link in list(socket.links):
        m.node_tree.links.remove(link)
    socket.default_value = m.diffuse_color
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metal
    ob.active_material = m


class Table:
    def __init__(self, scene):
        self.scene = scene
        self.wide = scene.render.resolution_x > scene.render.resolution_y
        self.layout = "landscape" if self.wide else "portrait"
        self.w, self.h = (844, 390) if self.wide else (390, 844)
        self.eye = scene.camera.matrix_world.translation
        self.rot = scene.camera.matrix_world.to_3x3()
        self.f = scene.camera.data.lens / scene.camera.data.sensor_height * self.h

    def point(self, x, y, z=0):
        ray = self.rot @ Vector((x - self.w / 2, self.h / 2 - y, -self.f))
        return self.eye + ray * ((z - self.eye.z) / ray.z)

    def place(self, ob, x, y, size=None, angle=None):
        z = ob.matrix_world.translation.z
        ob.location = (
            ob.parent.matrix_world.inverted() @ self.point(x, y, z) if ob.parent else self.point(x, y, z)
        )
        if size is not None:
            ob.scale = (size,) * 3
        if angle is not None:
            ob.rotation_euler.z = angle

    def screen(self, point):
        ray = self.rot.transposed() @ (point - self.eye)
        return (self.w / 2 - ray.x * self.f / ray.z, self.h / 2 + ray.y * self.f / ray.z)


def bake_settings(s, samples):
    prefs = bpy.context.preferences.addons["cycles"].preferences
    if any(d.type == "CUDA" for d in prefs.get_devices_for_type("CUDA")):
        prefs.compute_device_type = "CUDA"
        for d in prefs.devices:
            d.use = d.type == "CUDA"
        s.cycles.device = "GPU"
    s.render.threads_mode = "FIXED"
    s.render.threads = 8
    s.cycles.samples = samples


def label(ob):
    return ob.name.split(".")[0]


def numbered(s, key):
    return sorted(find(s, key), key=lambda item: item.name)


def material(name, rgb, shine=0, emission=0):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.diffuse_color = color(rgb)
    p = m.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = m.diffuse_color
    p.inputs["Roughness"].default_value = 0.83 - shine * 0.42
    p.inputs["Metallic"].default_value = shine
    p.inputs["Emission Color"].default_value = m.diffuse_color
    p.inputs["Emission Strength"].default_value = emission
    return m


def sheet(parent, name, outline, z, mat, depth=0):
    mesh = bpy.data.meshes.new(name)
    n = len(outline)
    verts = [(x, y, z) for x, y in outline]
    faces = [tuple(range(n))]
    if depth:
        verts.extend((x, y, z - depth) for x, y in outline)
        faces.append(tuple(reversed(range(n, 2 * n))))
        faces.extend((i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n))
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(mat)
    ob = bpy.data.objects.new(name, mesh)
    parent.users_collection[0].objects.link(ob)
    ob.parent = parent
    return ob


def clone(parent, collection):
    cp = parent.copy()
    if cp.data and cp.type == "LIGHT":
        cp.data = cp.data.copy()
    collection.objects.link(cp)
    for ch in list(parent.children):
        child = clone(ch, collection)
        child.parent = cp
    return cp


def page_finish():
    # Printed stock. Keep the endpaper plain, with two scales of pulp grain.
    for name, hues in [
        ("Midnight", ["614d75", "193e62", "131639"]),
        ("Pine letterpress", ["0f3733", "1a6952"]),
        ("Hearth", ["47172a", "7f3730"]),
    ]:
        tree = bpy.data.materials[name].node_tree
        for i, swatch in enumerate(hues):
            tree.nodes["Color Ramp"].color_ramp.elements[i].color = color(swatch)
        p = tree.nodes["Principled BSDF"]
        original = p.inputs["Base Color"].links[0].from_socket
        grain = tree.nodes.new("ShaderNodeTexNoise")
        grain.inputs["Scale"].default_value = 186
        grain.inputs["Detail"].default_value = 2
        grain.inputs["Roughness"].default_value = 0.65
        tree.links.new(tree.nodes["Texture Coordinate"].outputs["Generated"], grain.inputs["Vector"])
        mix = tree.nodes.new("ShaderNodeMixRGB")
        mix.blend_type = "MULTIPLY"
        mix.inputs[0].default_value = 0.56
        tree.links.new(original, mix.inputs[1])
        tree.links.new(grain.outputs["Fac"], mix.inputs[2])
        tree.links.new(mix.outputs[0], p.inputs["Base Color"])
        p.inputs["Roughness"].default_value = 0.94
        bump = tree.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.13
        bump.inputs["Distance"].default_value = 0.018
        tree.links.new(grain.outputs["Fac"], bump.inputs["Height"])
        tree.links.new(bump.outputs[0], p.inputs["Normal"])


def back_page(t):
    s = t.scene
    # The disabled Fold, Raise and Check Word buttons reveal the page.
    # Ink the little horizontal stars under their text with pine instead of foil.
    for ob in find(s, "Foil"):
        if ob.active_material.name != "Foil stars":
            continue
        middle = sum((Vector(p) for p in ob.bound_box), Vector()) / 8
        x, y = t.screen(ob.matrix_world @ middle)
        if (t.wide and 76 < x < 136 and 329 < y < 342) or (not t.wide and 45 < x < 345 and 763 < y < 778):
            ob.data = ob.data.copy()
            ob.active_material = material("Pressed pine", "337565", 0.07)
            print("Blind stamp", ob.name, round(x), round(y))
    for index, ob in enumerate(numbered(s, "Snowdrift")):
        finish(ob, ["393e62", "435578", "597da1"][index])
    for index, ob in enumerate(numbered(s, "Snow edge")):
        finish(ob, ["526891", "6a8cb0", "84b0ce"][index])
        ob.data.bevel_depth *= 0.78
    moon = one(s, "Moon")
    moon.scale *= 0.85
    for ob in moon.children:
        ob.active_material = material("December moon", "cce3de", emission=0.24)
    # A double line of foil along the sky page and a faint curtain of cut ribbons.
    sky = one(s, "Night page")
    fit = one(s, "Inky sky").dimensions.x * 0.5
    for side in [-1, 1]:
        for edge, w in ((0.074, 0.016), (0.143, 0.009)):
            x = side * (fit - edge)
            sheet(
                sky,
                "Bound edge",
                [(x, 0), (x + w, 0), (x + w, 6.1), (x, 6.1)],
                0.082,
                material("Sky edge", "b99053", shine=0.19, emission=0.046),
            )
    for i in range(3):
        pts = []
        for j in range(53):
            a = j / 52
            x = (2 * a - 1) * (fit - 0.16)
            wave = sin(a * 6.45 - 1 + i * 0.25) * 0.34 + sin(a * 12.1 + 0.9 + i * 0.23) * 0.21
            v = (2.74 if not t.wide else 1.46) + wave * (0.65 if t.wide else 1) - i * 0.14
            pts.append((x, v))
        pts.extend(
            (x, y + (0.07 + 0.07 * sin(8 * j / 52 + i)) * (1 if i else 2))
            for j, (x, y) in reversed(list(enumerate(pts)))
        )
        sheet(
            sky,
            "Northern light",
            pts,
            0.075 - i * 0.001,
            material("Northern light " + str(i), ("186376", "165970", "234e6b")[i], emission=0.051),
        )
    for ob in sky.children:
        if label(ob) == "Foil":
            ob.active_material = material("Starlight", "809ab3", emission=0.044)
    for ob in find(s, "Hinge seam"):
        finish(ob, "b79a64", 0.62, 0.24)


def snow_road(t, side, rows):
    """Three curling strips, two score lines and tiny paired prints on the bank."""
    s = t.scene

    def curve(i, x):
        y, left, right = rows[i]
        return y, left + x * (right - left)

    def trace(u):
        pts = []
        for i in range(len(rows) - 1):
            y0, x0 = curve(i, u)
            y1, x1 = curve(i + 1, u)
            for k in range(9):
                q = k / 9
                pts.append((x0 + (x1 - x0) * (1 - cos(pi * q)) / 2, y0 + (y1 - y0) * q))
        y, x = curve(-1, u)
        return pts + [(x, y)]

    specs = [
        (0, 0.30, 0.095, "7197c9"),
        (0.30, 0.66, 0.126, "a3c9e4"),
        (0.66, 1, 0.089, "e3eff3"),
        (0.659, 0.676, 0.133, "f5f6e9"),
        (0.292, 0.310, 0.14, "86b9dd"),
    ]
    anchor = one(s, "Cover")
    for i, (a, b, z, rgb) in enumerate(specs):
        verts = []
        for p, q in zip(trace(a), trace(b)):
            for u, (x, y) in ((a, p), (b, q)):
                v = t.point(x, y, z + 0.035 * cos((u - 0.6) * pi) + 0.032 * sin(y * 0.05))
                verts.append(v)
        faces = [
            (k, k + 1, k + 3, k + 2) if side == 1 else (k + 2, k + 3, k + 1, k)
            for k in range(0, len(verts) - 2, 2)
        ]
        data = bpy.data.meshes.new("Layer of snow")
        data.from_pydata(verts, [], faces)
        data.materials.append(material("Paper · " + rgb, rgb))
        ob = bpy.data.objects.new("Cut bank", data)
        find(s, "Folded snow")[0].users_collection[0].objects.link(ob)
    # Slightly sunken paper paw prints. These sit on the page and never move with the actors.
    path = trace(0.31)
    for i in range(2, len(path), 2):
        x, y = path[i]
        z = 0.235
        for dot in (0, 1):
            c = t.point(x + dot * 2.8, y + dot * 4.4, z)
            outline = [(c.x + 0.024 * cos(a * pi / 4), c.y + 0.036 * sin(a * pi / 4)) for a in range(8)]
            ob = sheet(anchor, "Snow print", outline, z, material("Prints", "5877a6"))
            ob.parent = None


def snow(t):
    s = t.scene
    for name in ["Snowy verge", "Track", "Fold line"]:
        for o in find(s, name):
            bpy.data.objects.remove(o, do_unlink=True)
    if t.wide:
        left = [(101, 78, 159), (147, 43, 199), (186, 33, 190), (232, 73, 222), (268, 34, 144)]
        right = [(100, 764, 653), (127, 795, 644), (159, 814, 624), (182, 771, 615)]
        banks = [
            (94, 185, 0.93),
            (165, 247, 1.025),
            (88, 271, 0.93),
            (749, 171, 1.158),
            (628, 181, 0.564),
            (675, 135, 0.712),
        ]
    else:
        left = [
            (215, 21, 55),
            (260, 6, 59),
            (300, 19, 50),
            (365, 7, 79),
            (408, 13, 63),
            (463, 4, 60),
            (504, 21, 76),
            (527, 15, 68),
        ]
        right = [
            (215, 371, 340),
            (261, 382, 332),
            (305, 371, 331),
            (355, 382, 308),
            (416, 374, 292),
            (472, 366, 316),
            (521, 382, 281),
        ]
        banks = [
            (32, 273, 0.425),
            (44, 406, 0.61),
            (44, 530, 0.62),
            (333, 425, 0.823),
            (330, 522, 0.790),
            (353, 308, 0.453),
        ]
    snow_road(t, 1, left)
    snow_road(t, -1, right)
    for n, (ob, (x, y, k)) in enumerate(zip(numbered(s, "Folded snow"), banks)):
        ob.location = t.point(x, y, 0.16)
        ob.scale = (k, k * 1.09, k)
        ob.rotation_euler.z = [0.025, -0.054, 0.029, 0.072, 0.037, -0.048][n]
    # Hand-cut lower edges make the folds read at 1x.
    for o in find(s, "Snow"):
        if label(o.parent) != "Fold":
            continue
        o.data = o.data.copy()
        v = o.data.vertices
        for j in range(6):
            for point in [v[j], v[j + 6]]:
                if j < 5:
                    point.co.y -= (0.12, 0.195, 0.17, 0.188, 0.10)[j]
                    point.co.x *= 1.06
    for o in find(s, "Branch"):
        left = o.parent.scale.x < 0
        dark = o.active_material.name.endswith(("487395", "244663"))
        o.active_material = material(
            "Fir " + str((left, dark)),
            ("33726c" if left else "13424d") if not dark else ("356083" if left else "1e405b"),
        )


def key(o, path, f, value):
    setattr(o, path, value)
    o.keyframe_insert(data_path=path, frame=f)


def animate(pivot, start, end, poses):
    for u, rotation, k in poses:
        f = round(start + (end - start) * u)
        key(pivot, "rotation_euler", f, rotation)
        key(pivot, "scale", f, k)


def rise(t, ob, spot, start, duration, yaw, lean=0.84):
    x, y, k = spot
    ob.animation_data_clear()
    ob.location = t.point(x, y, 0.16)
    ob["street"] = "Flop" if start < 39 else "Turn" if start < 78 else "River"
    # The leaf swings past the sightline. Its folded relief opens as the hinge stands.
    rot = math.atan2(t.eye.z - 0.16, t.eye.y - ob.location.y)
    poses = []
    for u, swing, pleat, depth in [
        (0, 0, 0.001, 0.001),
        (0.20, 0.26, 0.56, 0.38),
        (0.53, 0.94, 0.97, 0.95),
        (0.73, 1.064, 1.012, 1.02),
        (0.88, 0.982, 0.998, 1),
        (1, 1, 1, 1),
    ]:
        angle = rot + (lean - rot) * swing
        poses.append((u, (angle, 0, yaw * pleat), (k * pleat, k, k * depth)))
    animate(ob, start, start + duration, poses)


def cast(t):
    s = t.scene
    # Revive the second house from the landscape art in both orientations.
    if not t.wide:
        other = next(scene for scene in bpy.data.scenes if scene != s)
        clone(one(other, "Cottage · neighbour"), one(s, "Cottage").users_collection[0])
    if t.wide:
        firs = [(82, 185, 1.02), (188, 176, 0.596), (665, 120, 0.72), (789, 141, 0.709), (803, 168, 0.585)]
        snowman, post, other, mail, spruce = (
            (89, 268, 1.075),
            (738, 164, 0.956),
            (691, 129, 0.608),
            (620, 180, 0.811),
            (170, 245, 0.848),
        )
    else:
        firs = [(30, 272, 0.65), (26, 474, 0.62), (354, 270, 0.654), (355, 369, 0.589), (360, 510, 0.717)]
        snowman, post, other, mail, spruce = (
            (45, 526, 0.794),
            (338, 423, 0.775),
            (351, 312, 0.438),
            (306, 516, 0.962),
            (42, 406, 0.702),
        )
    for n, (obj, p) in enumerate(zip(numbered(s, "Evergreen"), firs)):
        rise(t, obj, p, [1, 6, 3, 1, 9][n], 30, [0.034, -0.089, 0.091, 0.061, 0.08][n])
    man = one(s, "Snowman")
    rise(t, man, snowman, 4, 32, -0.054)
    rise(t, one(s, "Cottage"), post, 39, 32, 0.076)
    rise(t, one(s, "Cottage · neighbour"), other, 42, 31, -0.08)
    rise(t, one(s, "Letters"), mail, 45, 33, 0.094)
    rise(t, one(s, "The big spruce"), spruce, 78, 39, -0.055, 0.85)
    for name in ("Curl of smoke", "Light in the window"):
        for o in find(s, name):
            if o.animation_data:
                o.animation_data_clear()
            if o.type == "LIGHT":
                o.data.animation_data_clear()
                o.data.energy = 2.15
            else:
                o.scale *= 0.80
    # Both cameras use this same cutout. Keep the last puff below Help in landscape.
    for i, o in enumerate(
        sorted(
            [ob for ob in one(s, "Cottage").children if label(ob) == "Curl of smoke"],
            key=lambda x: x.location.y,
        )
    ):
        o.location.x = 0.615 + 0.077 * i
        o.location.y = 1.893 + 0.126 * i
        o.scale *= 0.87
    twig = numbered(s, "Twig")[1]
    twig.animation_data_clear()
    for frame, z in [
        (1, -0.92),
        (22, -0.92),
        (31, -0.56),
        (38, -0.708),
        (139, -0.708),
        (149, -0.254),
        (159, -0.725),
        (171, -0.38),
        (180, -0.539),
    ]:
        key(twig, "rotation_euler", frame, (0, 0, z))
    flag = next(o for o in find(s, "Flag") if o.type == "EMPTY")
    flag.animation_data_clear()
    for frame, z in [(1, -1.15), (140, -1.15), (157, 0.082), (166, -0.245), (177, -0.127)]:
        key(flag, "rotation_euler", frame, (0, 0, z))
    # A little bit of foil on the gables, and a line of punched-out dots on each mitten.
    for cottage in (one(s, "Cottage"), one(s, "Cottage · neighbour")):
        for side in (-1, 1):
            for n in range(4):
                x = side * (0.304 + 0.162 * n)
                y = 1.29 - 0.141 * n
                w = 0.045 if n % 2 else 0.058
                sheet(
                    cottage,
                    "Paper diamonds",
                    [(x - w, y), (x, y - w * 1.25), (x + w, y), (x, y + w * 1.25)],
                    0.15,
                    material("Honey foil", "ffc875", 0.32, 0.14),
                    0.009,
                )


def illuminate(t):
    s = t.scene
    for o in find(s, "Light"):
        o.animation_data_clear()
        n = numbered(s, "Bough").index(o.parent.parent)
        f = 117 + [0, 6, 11, 15][n] + (2 if o.parent.location.x > 0 else 0)
        for frame, k in ((f, 0.001), (f + 9, 1.105), (f + 15, 1.025)):
            key(o, "scale", frame, (k,) * 3)
    for o in find(s, "Glow"):
        o.data.animation_data_clear()
        for fr, e in [(117, 0), (142, 9), (157, 6)]:
            key(o.data, "energy", fr, e)
    for o in find(s, "Glint"):
        if not o.animation_data:
            continue
        o.animation_data_clear()
        f = 148 if label(o.parent) == "The big spruce" else 126
        for fr, k in [(f, 0.001), (f + 10, 1.04), (f + 20, 0.65)]:
            key(o, "scale", fr, (k,) * 3)
    star = one(s, "Star hinge")
    star.animation_data_clear()
    # The centre crease opens as the leaf turns, preserving the outline and ten gold facets.
    for fr, turn, roll, k in [
        (137, -1.57, -0.175, 0.001),
        (144, -1.21, -0.125, 0.73),
        (155, -0.325, 0.067, 1.11),
        (163, 0.057, 0.016, 1.17),
        (172, -0.075, -0.028, 1.074),
        (178, 0, 0, 1.087),
    ]:
        key(star, "rotation_euler", fr, (0, turn, roll))
        key(star, "scale", fr, (k,) * 3)
    foil = one(s, "Star foil")
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = foil
    foil.select_set(True)
    bpy.ops.object.convert(target="MESH")
    for o in star.children:
        o.shape_key_add(name="Basis")
        crease = o.shape_key_add(name="Valley fold")
        for v in crease.data:
            x = v.co.x
            v.co.x = x * 0.165
            v.co.z += abs(x) * 0.94
        for fr, q in [(137, 1.0), (146, 0.86), (157, 0.16), (165, 0.0)]:
            key(crease, "value", fr, q)
    for o in find(s, "Bulb"):
        bs = o.active_material.node_tree.nodes["Principled BSDF"]
        bs.inputs["Emission Strength"].default_value = 2.4


def flakes(t):
    wide = t.wide
    points = (
        [(25, 152), (125, 148), (224, 170), (29, 243), (193, 273), (690, 168), (585, 176), (820, 174)]
        if wide
        else [(14, 265), (54, 314), (72, 378), (18, 432), (62, 471), (369, 278), (297, 405), (372, 508)]
    )
    for n, (ob, (x, y)) in enumerate(zip(numbered(t.scene, "Snowflake"), points)):
        ob.animation_data_clear()
        f = 137 + [0, 10, 14, 4, 21, 13, 8, 17][n]
        k = (0.14, 0.1, 0.145, 0.125, 0.159, 0.121, 0.125, 0.151)[n] * (1.15 if wide else 1)
        fall = (58 if wide else 71) * (0.74 + 0.08 * (n % 4))
        for m in range(9):
            q = m / 8
            frame = round(f + q * (219 - f))
            z = 2.9 - q * 0.74
            point = t.point(
                x + (1 if n % 2 else -1) * 8 * sin(q * tau), y - fall * (1 - q) + 3 * sin(q * pi), z
            )
            key(ob, "location", frame, point)
            key(
                ob,
                "rotation_euler",
                frame,
                (0.375 + 0.4 * cos(q * tau + n), 0.63 * sin(q * tau + n), n * 0.4 + q * 2.62),
            )
            key(ob, "scale", frame, (k * min(1, q * 4 + 0.001),) * 3)


def main():
    assert Path(bpy.data.filepath).name == "winter.blend"
    WORK.mkdir(parents=True, exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0
    page_finish()
    for s in sorted(bpy.data.scenes, key=lambda scene: scene.render.resolution_x):
        bpy.context.window.scene = s
        s.frame_set(82)
        t = Table(s)
        s.render.fps = 60
        s.frame_end = POSES[-1]
        s.timeline_markers.clear()
        for f, title in zip(POSES, ["Preflop", "Flop", "Turn", "River", "Win"]):
            s.timeline_markers.new(title, frame=f)
        back_page(t)
        snow(t)
        cast(t)
        illuminate(t)
        flakes(t)
        s.frame_set(219)
        s.render.filepath = "//" + t.layout
        print(s.name, s.statistics(bpy.context.view_layer), flush=True)
    bpy.context.window.scene = min(bpy.data.scenes, key=lambda sc: sc.render.resolution_x)
    bpy.ops.wm.save_as_mainfile(filepath=str(BOOK), compress=True, relative_remap=False)
    if "--" in sys.argv:
        pct, samples, *frames = sys.argv[sys.argv.index("--") + 1 :]
        for s in bpy.data.scenes:
            bpy.context.window.scene = s
            t = Table(s)
            bake_settings(s, int(samples))
            s.render.resolution_percentage = int(pct)
            s.render.use_persistent_data = True
            for f in frames:
                s.frame_set(int(f))
                s.render.filepath = str(WORK / (t.layout + "-art-" + f + ".png"))
                bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    main()
