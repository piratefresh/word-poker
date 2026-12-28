"""Render the die-cut postcard, snowman stamp and two numbered ornament backgrounds."""

from math import cos, sin, tau
from pathlib import Path
import random
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True
from build import HERE, WORK, bake_settings, color


def mesh_object(name, layer, verts, faces):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    ob = bpy.data.objects.new(name, me)
    layer.objects.link(ob)
    return ob


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.name = "Winter post"
layer = scene.collection
output = WORK / "after-hand"
output.mkdir(exist_ok=True, parents=True)
rng = random.Random(1338)


def material(name, tint, metal=0, rough=0.65):
    m = bpy.data.materials.new(name)
    if not m.node_tree:
        m.use_nodes = True
    m.diffuse_color = color(tint)
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = m.diffuse_color
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Roughness"].default_value = rough
    return m


def point(x, y, z):
    return Vector((x, -y, z)) / 50


def shape(name, loops, surfaces, bevel=0):
    """A stack of contours, seen from above. Positive y runs down the page."""
    n = len(loops[0])
    faces = []
    for j in range(len(loops) - 1):
        for i in range(n):
            a, b = j * n + i, j * n + (i + 1) % n
            faces.append((a, a + n, b + n, b))
    top = len(loops) * n
    faces.append(tuple(reversed(range(top - n, top))))
    ob = mesh_object(name, layer, [point(*p) for contour in loops for p in contour], faces)
    for m in surfaces:
        ob.data.materials.append(m)
    for f in ob.data.polygons:
        f.material_index = min(f.index // n, len(surfaces) - 1)
    if bevel:
        mod = ob.modifiers.new("Worn edge", "BEVEL")
        mod.width, mod.segments = bevel / 50, 3
        ob.modifiers.new("Face normals", "WEIGHTED_NORMAL")
    return ob


def face(name, coords, z, mat, thickness=0, bevel=0):
    if sum(a * d - b * c for (a, b), (c, d) in zip(coords, coords[1:] + coords[:1])) < 0:
        coords = coords[::-1]
    levels = [z - thickness, z] if thickness else [z]
    return shape(name, [[(x, y, h) for x, y in coords] for h in levels], [mat], bevel)


def turn(name, cx, cy, radial, mats, count=48, bevel=0):
    return shape(
        name,
        [
            [(cx + r * cos(tau * i / count), cy + r * sin(tau * i / count), z) for i in range(count)]
            for r, z in radial
        ],
        mats,
        bevel,
    )


def line(name, points, z, radius, mat):
    data = bpy.data.curves.new(name, "CURVE")
    data.dimensions = "3D"
    data.bevel_depth = radius / 50
    data.bevel_resolution = 2
    s = data.splines.new("POLY")
    s.points.add(len(points) - 1)
    for q, (x, y) in zip(s.points, points):
        q.co = (*point(x, y, z), 1)
    ob = bpy.data.objects.new(name, data)
    layer.objects.link(ob)
    ob.data.materials.append(mat)


def group(name):
    global layer
    layer = bpy.data.collections.new(name)
    scene.collection.children.link(layer)


cream = material("Unprinted snow", "fffae9")
dark = material("Pine ink", "11374a")
pine = material("Pine", "0d6753")
light_pine = material("Cut pine", "3b967b")
navy = material("Ink", "193657")
blue = material("Ice blue", "4b8bb6")
ice = material("Snow", "b9dded")
red = material("Postal red", "cc2538")
wine = material("Cranberry", "830d2d")
shine = material("Rose", "fc5942", 0.12)
yellow = material("Gold foil", "ffc14a", 0.27, 0.41)
glint = material("Edge gilt", "fff3a9", 0.29, 0.35)
brass = material("Ornament cap", "b97821", 0.3)
orange = material("Carrot", "ff7c25")


def disc(name, x, y, r, z, mat, n=24):
    return turn(name, x, y, [(r, z - 0.14), (r, z)], [mat], n)


def star(x, y, r, z, m):
    face(
        "Foil",
        [
            (
                x + cos(i * tau / 8) * r * (0.32 if i % 2 else 1),
                y + sin(i * tau / 8) * r * (0.32 if i % 2 else 1),
            )
            for i in range(8)
        ],
        z,
        m,
        0.12,
    )


def paper():
    group("01   Winter post")
    pulp = material("Ivory laid paper", "f8e9c6")
    nodes, link = pulp.node_tree.nodes, pulp.node_tree.links.new
    grain = nodes.new("ShaderNodeTexNoise")
    grain.inputs["Scale"].default_value = 74
    grain.inputs["Roughness"].default_value = 0.72
    grain.inputs["Detail"].default_value = 4
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = color("e3be87")
    ramp.color_ramp.elements[1].color = color("fff9e4")
    link(grain.outputs["Fac"], ramp.inputs[0])
    link(ramp.outputs[0], nodes["Principled BSDF"].inputs["Base Color"])
    corner = [(8, 6), (360, 6), (363, 9), (363, 192), (359, 196), (9, 196), (5, 192), (5, 9)]

    def contour(k, z, shift=0):
        return [(184 + (x - 184) * k, 101 + (y - 101) * k + shift, z) for x, y in corner]

    shape(
        "Postcard",
        [contour(1.008, -3.2, 1.4), contour(1.005, -0.65, 0.5), contour(1, 0)],
        [brass, cream, pulp],
    )
    # Encircle the card in airmail print. The margin inside it is free for live type.
    for i in range(23):
        a = 12 + 15 * i
        for y in (9, 188):
            face(
                "Airmail",
                [(a, y + 5), (a + 4, y), (a + 12, y), (a + 8, y + 5)],
                0.14,
                red if i % 2 == 0 else navy,
            )
    for i in range(11):
        a = 18 + 15 * i
        for x in (8, 355):
            face(
                "Airmail",
                [(x, a + 4), (x + 5, a), (x + 5, a + 8), (x, a + 12)],
                0.14,
                navy if i % 2 else red,
            )
    line("Scoring", [(16, 17), (352, 17), (352, 185), (16, 185), (16, 17)], 0.18, 0.48, brass)


def stamp():
    group("02   The village postmark")

    # A tiny two-colour print of the snowman, on a perforated sheet.
    def p(x, y):
        return (327 + 0.984 * x + 0.172 * y, 33 - 0.172 * x + 0.984 * y)

    def path(v, z, m):
        return face("Printed", [p(*point) for point in v], z, m, 0.18)

    def dot(x, y, r, z, m):
        return disc("Printed", *p(x, y), r, z, m)

    for y in (-21, 21):
        for i in range(-4, 5):
            dot(i * 4, y, 1.77, 1.75, cream)
    for x in (-18, 18):
        for i in range(-5, 6):
            dot(x, i * 3.9, 1.77, 1.75, cream)
    path([(-18, -21), (18, -21), (18, 21), (-18, 21)], 1.8, cream)
    path([(-15.4, -18), (15.4, -18), (15.4, 18), (-15.4, 18)], 2, red)
    path([(-14, -16.6), (14, -16.6), (14, 16.6), (-14, 16.6)], 2.22, navy)
    for x, y in [(-10, -12), (9, -7), (-9, 3), (11, 9)]:
        star(*p(x, y), 1.5, 2.46, glint)
    path([(-14, 12), (0, 9), (14, 13), (14, 16.6), (-14, 16.6)], 2.35, ice)
    dot(0, 7, 8, 2.6, cream)
    dot(0, -3, 6.4, 2.8, cream)
    for x in (-2, 2):
        dot(x, -4, 0.76, 3.1, dark)
    for y in (7, 11):
        dot(0, y, 0.81, 3.1, navy)
    path([(-0.8, -3), (5, -1), (-0.8, -0.5)], 3.2, orange)
    path([(-7, 0), (6, 2), (6, 4), (3, 4), (4, 11), (1, 11), (0, 4), (-7, 3)], 3.2, red)
    path([(-8, -7), (-4, -8), (-5, -14), (3, -14), (4, -8), (6, -8), (6, -6), (-8, -5)], 3.3, red)
    for j in range(3):
        line(
            "Cancellation",
            [(279 + i, 28 + j * 3.2 + 1.4 * sin(i * 0.24)) for i in range(32)],
            3.54,
            0.59,
            navy,
        )


def sprig():
    group("03   Paper spruce and holly")
    for r, ang in [(46, 0.37), (47, 1.22), (49, 0.81)]:
        x, y = 9, 7

        def p(a, b):
            return (x + cos(ang) * a - sin(ang) * b, y + sin(ang) * a + cos(ang) * b)

        line("Twig", [p(0, 0), p(r, 0)], 1.6, 0.81, brass)
        for side in [-1, 1]:
            for i in range(7):
                d = 6 + i * 5
                w = (5.3 - i * 0.41) * side
                face(
                    "Needle",
                    [p(d, 0), p(d + 6, w), p(d + 14, w * 1.32), p(d + 8, w * 0.32)],
                    1.86 + i * 0.21,
                    light_pine if side > 0 else pine,
                    0.33,
                )
    for x, y in [(25, 21), (22, 29), (30, 28)]:
        turn("Berry", x, y, [(4.8, 3.6), (4.6, 5), (3.6, 6.2)], [wine, red, red], 24)
        disc("Speckle", x - 1.6, y - 1.4, 1.02, 6.58, cream)
    star(50, 24, 3.8, 2, yellow)
    star(26, 54, 4.6, 2, yellow)


def ornament(x, selected):
    group("05   Lit" if selected else "04   Frosted")
    y = 33.1
    mat = material("Gilded" if selected else "Blue lacquer", "ffce48" if selected else "103951", 0.12, 0.54)
    mid = yellow if selected else blue
    low = brass if selected else navy
    high = glint if selected else ice
    line(
        "Loop",
        [(x + 3.2 * cos(i * tau / 28), 6.5 + 3.25 * sin(i * tau / 28)) for i in range(29)],
        1,
        1.12,
        brass,
    )
    face("Brass fitting", [(x - 5, 8), (x + 5, 8), (x + 6, 14), (x - 6, 14)], 2.9, brass, 2, 0.45)
    for i in range(-2, 3):
        line("Rib", [(x + 1.75 * i, 8.6), (x + 1.75 * i, 13)], 3.2, 0.55, yellow)
    turn(
        "Paper bauble",
        x,
        y,
        [(21, 0), (22.1, 2), (22, 3.3), (20.8, 4.25), (19, 4.8), (16.4, 5.2), (15.4, 5.72)],
        [low, mid, high, mid, low, high, mat],
        48,
        0.13,
    )
    for k in range(16):
        a = k * tau / 16

        def p(r, d):
            return (x + r * cos(a + d), y + r * sin(a + d))

        face("Pleat", [p(16.35, 0), p(20.75, -0.091), p(20.75, 0.091)], 5.25, mid if k % 2 else high, 0.1)
    star(x - 12, y - 12, 3.3, 5.64, cream)
    star(x + 12, y + 12, 2.3, 5.64, high)


def light(name, pos, aim, power, size, tint):
    data = bpy.data.lights.new(name, "AREA")
    data.energy, data.shape, data.size, data.color = power, "DISK", size, tint
    ob = bpy.data.objects.new(name, data)
    layer.objects.link(ob)
    ob.location = point(*pos)
    ob.rotation_euler = (point(aim, 65, 0) - ob.location).to_track_quat("-Z", "Y").to_euler()


def render():
    bpy.context.preferences.filepaths.save_version = 0
    scene.render.engine = "CYCLES"
    scene.render.film_transparent = True
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "Khronos PBR Neutral"
    scene.world = bpy.data.worlds.new("Soft fill")
    scene.world.color = (0.42, 0.43, 0.54)
    group("06   Light and lenses")
    light("Window", (-60, -220, 473), 164, 1850, 5.2, (1, 0.91, 0.77))
    light("Bounce", (464, 85, 351), 330, 645, 4, (0.86, 0.95, 1))
    light("Glint", (153, 375, 174), 181, 345, 2.6, (1, 0.6, 0.29))
    samples = int(sys.argv[sys.argv.index("--") + 1]) if "--" in sys.argv else 64
    bake_settings(scene, samples)
    scene.render.resolution_percentage = 100
    scene.render.use_persistent_data = True
    scene.frame_end = 3
    shots = [("postcard", 0, 368, 202), ("frost", 380, 60, 60), ("gold", 450, 60, 60)]
    for number, (name, left, w, h) in enumerate(shots, 1):
        lens = bpy.data.cameras.new(name)
        lens.type, lens.ortho_scale = "ORTHO", w / 50
        cam = scene.camera = bpy.data.objects.new(name, lens)
        cam.location = point(left + w / 2, h / 2, 122)
        layer.objects.link(cam)
        scene.timeline_markers.new(name, frame=number).camera = cam
        scene.frame_set(number)
        scene.render.resolution_x, scene.render.resolution_y = w * 3, h * 3
        scene.render.filepath = str(output / (name + ".png"))
        bpy.ops.render.render(write_still=True)
    scene.frame_set(1)
    scene.render.resolution_x, scene.render.resolution_y = 1104, 606
    scene.render.filepath = "//results/postcard-"
    if samples >= 48:
        bpy.ops.wm.save_as_mainfile(filepath=str(HERE / "winter-post.blend"), compress=True)


paper()
stamp()
sprig()
ornament(410, False)
ornament(480, True)
render()
