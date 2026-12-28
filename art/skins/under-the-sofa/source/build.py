"""Reframe the supplied gallery rig for the three phone layouts, without touching the study."""
from pathlib import Path
from math import cos, sin, tau, pi, sqrt
import sys
import bpy
from mathutils import Vector, Matrix

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parents[1]
WORK = HERE.parents[2] / ".tmp" / "sto-1340"
TABLE = HERE / "under-the-sofa.blend"
POSES = (1, 39, 78, 117, 219)


def label(ob):
    return ob.name.split(".")[0]


def find(scene, name):
    return [o for o in scene.objects if label(o) == name]


def one(scene, name):
    [obj] = find(scene, name)
    return obj


def children(root, name):
    return [o for o in root.children if label(o) == name]


def remove_tree(obj):
    for child in list(obj.children):
        remove_tree(child)
    bpy.data.objects.remove(obj, do_unlink=True)


def color(rgb):
    return tuple((int(rgb[k:k + 2], 16) / 255) ** 2.2 for k in (0, 2, 4)) + (1,)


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
    s.cycles.use_denoising = True
    s.render.image_settings.file_format = "PNG"
    s.render.resolution_percentage = 100
    s.render.use_persistent_data = True


def key(ob, frame, *properties):
    for prop in properties:
        ob.keyframe_insert(prop, frame=frame)


def mesh(parent, name, pts, faces, mat):
    data = bpy.data.meshes.new(name)
    data.from_pydata(pts, [], faces)
    data.materials.append(mat)
    data.update()
    obj = bpy.data.objects.new(name, data)
    parent.users_collection[0].objects.link(obj)
    obj.parent = parent
    return obj


def line(parent, name, coords, radius, mat, cyclic=False):
    data = bpy.data.curves.new(name, "CURVE")
    data.dimensions = "3D"
    data.bevel_depth = radius
    data.bevel_resolution = 1
    path = data.splines.new("POLY")
    path.points.add(len(coords) - 1)
    for v, p in zip(path.points, coords):
        v.co = (*p, 1)
    path.use_cyclic_u = cyclic
    obj = bpy.data.objects.new(name, data)
    data.materials.append(mat)
    parent.users_collection[0].objects.link(obj)
    obj.parent = parent
    return obj


class Table:
    """Match the original vertical sensor, even in landscape."""
    def __init__(self, s):
        self.scene = s
        self.wide = s.render.resolution_x > s.render.resolution_y
        self.layout = "landscape" if self.wide else "portrait"
        self.w, self.h = (844, 390) if self.wide else (390, 844)
        self.eye = s.camera.matrix_world.translation
        self.rot = s.camera.matrix_world.to_3x3()
        self.f = s.camera.data.lens / s.camera.data.sensor_height * self.h

    def point(self, x, y, z=0):
        ray = self.rot @ Vector((x - self.w / 2, self.h / 2 - y, -self.f))
        return self.eye + ray * ((z - self.eye.z) / ray.z)

    def screen(self, p):
        v = self.rot.transposed() @ (p - self.eye)
        return self.w / 2 - v.x * self.f / v.z, self.h / 2 + v.y * self.f / v.z

    def place(self, root, x, y, width, height, z=0.03):
        """Fit the projected silhouette including the toe, ear tips or coin stack."""
        root.location = self.point(x, y, z)
        root.scale = (1,) * 3
        bpy.context.view_layer.update()
        deps = bpy.context.evaluated_depsgraph_get()
        local = root.matrix_world.inverted()
        points = []
        for obj in [root, *root.children_recursive]:
            if obj.type not in ("MESH", "CURVE"):
                continue
            o = obj.evaluated_get(deps)
            m = o.to_mesh()
            xf = local @ o.matrix_world
            points.extend(xf @ v.co for v in m.vertices)
            o.to_mesh_clear()
        for _ in range(4):
            xf = Matrix.LocRotScale(root.location, root.rotation_euler, root.scale)
            u, v = zip(*(self.screen(xf @ p) for p in points))
            root.scale *= min(width / (max(u) - min(u)), height / (max(v) - min(v)))
            oldx, oldy = self.screen(root.location)
            root.location = self.point(oldx + x - (max(u) + min(u)) / 2,
                                       oldy + y - (max(v) + min(v)) / 2, z)
        return root.matrix_basis.copy()


def bunnies(s):
    return sorted([o for o in find(s, "Dust bunny") if not o.parent], key=lambda o: o.location.x)


def parts(s):
    left, right = bunnies(s)
    return {"Peach": left, "Lilac": right, "Marble": one(s, "Cat’s eye"),
            "Crayon": next(o for o in find(s, "Crayon") if not o.parent)}


def layouts(t):
    # Centre, maximum width and height in points. Only the east props need
    # to move for Raise. The banner for a spectator occupies a different strip.
    if t.wide:
        return {
            "Peach": [(93, 147, 70, 85)],
            "Lilac": [(734, 143, 61, 74), (686, 145, 45, 57)],
            "Marble": [(652, 143, 59, 59), (627, 149, 50, 49)],
            "Crayon": [(802, 132, 60, 109), (582, 145, 33, 70)],
        }
    return {
        "Peach": [(36, 327, 48, 60)],
        "Lilac": [(354, 330, 48, 60), (349, 301, 34, 43)],
        "Marble": [(344, 409, 54, 54), (347, 361, 47, 47), (315, 410, 50, 50)],
        "Crayon": [(332, 487, 92, 56), (376, 312, 14, 68), (370, 427, 23, 84)],
    }


def arrange(t):
    s = t.scene
    s.frame_set(1)
    left, right = bunnies(s)
    # Retain the original axes and independent ears. Store the other layout
    # transforms on the parent for a separate, directly seekable GLB track.
    for kind, obj in parts(s).items():
        xforms = []
        for i, spec in enumerate(layouts(t)[kind]):
            if kind == "Crayon":
                obj.rotation_euler.z = (0.20 if t.wide else 1.02) if not i else (0.32 if t.wide else 0.09)
            t.place(obj, *spec, 0.23 if kind == "Crayon" else 0.03)
            if kind == "Crayon":
                obj.location.z = 0.245 * obj.scale.x + 0.016
            xforms.append(obj.matrix_basis.copy())
        obj.matrix_basis = xforms[0]
        for i, desc in enumerate(("Play", "Raise", "Watch")):
            tr = xforms[i] if i < len(xforms) else xforms[0]
            p, q, k = tr.decompose()
            obj[desc] = [*p, q.x, q.y, q.z, q.w, *k]
    # A steeply tilted Q and an extra coin over its corner separate the lost
    # tile from the five upright, evenly spaced, playable tiles.
    q = one(s, "Q tile and coins")
    q.rotation_euler.z += 0.088
    loose = next(o for o in find(s, "Doubloon") if not o.parent)
    buttons = sorted(find(s, "Button"), key=lambda o: o.name)
    slipper = one(s, "Slipper")
    slipper.rotation_euler.z = -0.89
    for o in find(s, "Lint"):
        remove_tree(o)
    if t.wide:
        t.place(slipper, 187, 49, 40, 54, -0.105)
        t.place(q, 99, 237, 78, 85, 0.043)
        t.place(loose, 130, 254, 29, 30, 0.87)
        t.place(buttons[0], 164, 223, 25, 25)
        t.place(buttons[1], 183, 260, 21, 21)
    else:
        t.place(slipper, 137, 106, 36, 44, -0.105)
        t.place(q, 41, 412, 62, 69, 0.043)
        t.place(loose, 65, 427, 23, 23, 0.72)
        t.place(buttons[0], 22, 257, 24, 24)
        t.place(buttons[1], 27, 467, 19, 19)
    # Raise the skirt clear of the slipper's star. The back row stays in soft shadow.
    couch = one(s, "Couch")
    couch.location.y += 0.44 if t.wide else 0.39
    for fringe in children(couch, "Fringe"):
        x, _ = t.screen(fringe.matrix_world.translation)
        if abs(x - (186 if t.wide else 134)) < 29:
            fringe.scale.z = 0.55
            fringe.rotation_euler.y = 0.4 if x < (186 if t.wide else 134) else -0.4
    lamp = one(s, "Lamplight")
    lamp.location = slipper.location + Vector((0.42, -0.38, 1.47))
    lamp.data.energy = 47
    lamp.data.shadow_soft_size = 0.68
    patch = children(slipper, "Patch")[0]
    patch.data.materials[0] = material("Soft star", "ffbd5a", 0.07, 0.48)
    # A short tail of cotton remains threaded through the green button.
    parent = buttons[0]
    tail = [(0.12, 0.031, 0.075), (0.16, -0.13, 0.125), (0.4, -0.25, 0.06),
            (0.58, -0.08, 0.06), (0.5, 0.12, 0.045), (0.39, 0.065, 0.054),
            (0.47, -0.17, 0.05), (0.71, -0.36, 0.045)]
    thread = line(parent, "Cotton", tail, 0.014, material("Seafoam cotton", "8af5cb", 0.06, 0.23))
    thread.data.splines[0].type = "NURBS"
    thread.data.splines[0].use_endpoint_u = True
    thread.data.resolution_u = 3
    for obj in (slipper, q, loose, *buttons):
        obj["StaticProp"] = True
    bpy.context.view_layer.update()

def corner(t):
    """Roll one corner around a diagonal axis. The reverse, cut edge and
    printed foil all share the same bend, including the reveal of the suit."""
    s = t.scene
    root = one(s, "Card")
    old = one(s, "Violet linen")
    w, h = (old.dimensions.x / 2, old.dimensions.y / 2)
    front = old.data.materials[0]
    span = 1.94 if t.wide else 1.68
    radius = 0.235
    angle = 2.57
    stock = 0.067
    cream = material("Cotton reverse", "ffeac2", 0.03, 0.25)
    cut = material("Honey cut edge", "e7a25c", 0.14, 0.09)
    heart = material("Reverse diamond", "b2224b", 0.17, 0.06)
    for obj in list(root.children):
        kind = label(obj)
        if kind in ("Violet linen", "Foil edge", "Cut edges"):
            remove_tree(obj)
        if kind in ("Card suit", "Printed ray"):
            # Flatten the old bend first. Move the two rays clear of the fold.
            if kind == "Card suit" and obj.data.vertices[0].co.x < 0 and obj.data.vertices[0].co.y > 0:
                remove_tree(obj)
                continue
            for v in obj.data.vertices:
                x, y, z = v.co
                v.co.z = 0.029 if kind == "Card suit" else 0.008
                if x + w + h - y < span + 0.14:
                    v.co.y = x + w + h - span - 0.14
    def bend(x, y, z):
        distance = max(0, (span - w - x - h + y) / sqrt(2))
        a = min(angle, distance / radius)
        tip = max(0, distance - radius * angle)
        along = (radius - z) * sin(a) + tip * cos(a)
        d = (distance - along) / sqrt(2)
        return x + d, y - d, radius - (radius - z) * cos(a) + tip * sin(a)

    def edge(inset=0, steps=7):
        # A rounded rectangle, winding counter-clockwise from the top right.
        r = max(0.1, 0.333 - 0.5 * inset)
        u, v = w - r - inset, h - r - inset
        result = []
        for i, (cx, cy) in enumerate(((u, v), (-u, v), (-u, -v), (u, -v))):
            for k in range(steps + 1):
                a = (i + k / steps) * pi / 2
                result.append((cx + r * cos(a), cy + r * sin(a)))
            for k in range(1, 25):
                dist = k / 25
                # Densest near the curling edge.
                result.append(((u - 2 * u * (1 - (1 - dist)**2), v+r),
                               (-u-r, v - 2 * v * dist**2),
                               (-u + 2 * u * dist, -v-r),
                               (u+r, -v + 2 * v * dist))[i])
        return result

    # Bands cut normal to the diagonal, so no triangle bridges the rolled edge.
    def clip(poly, cutoff, keep):
        out = []
        for a, b in zip(poly, poly[1:] + poly[:1]):
            pa, pb = (keep * (x + w + h - y - cutoff) for x, y in (a, b))
            if pa >= 0:
                out.append(a)
            if (pa < 0) != (pb < 0):
                k = pa / (pa - pb)
                out.append(tuple((1-k) * v + k * u for v, u in zip(a, b)))
        return out

    def surface(name, polygon, z, mat):
        verts, faces = [], []
        cuts = [span * i / 30 for i in range(31)] + [2 * (w + h) + 1]
        for a, b in zip(cuts, cuts[1:]):
            poly = clip(clip(polygon, a, 1), b, -1)
            if len(poly) < 3:
                continue
            offset = len(verts)
            verts.extend(bend(*v, z) for v in poly)
            faces.append(tuple(range(offset, len(verts))))
        obj = mesh(root, name, verts, faces, mat)
        return obj

    outline = edge()
    surface("Violet linen", outline, 0, front)
    surface("Face of the card", outline, -stock, cream)
    # Inset pips printed on the cream side of the paper.
    d = 0.39
    pts = [(-w+d+i, h-d+j) for i, j in ((0, 0.225), (-0.138, 0), (0, -0.225), (0.138, 0))]
    surface("Scarlet diamond", pts, -stock-0.007, heart)
    pts = []
    for a, b in zip(outline, outline[1:] + outline[:1]):
        count = 1
        if min(x + w + h - y for x, y in (a, b)) <= span:
            count = 8
        for i in range(count):
            p = [(1-i/count)*x + (i/count)*y for x, y in zip(a, b)]
            pts.extend([bend(*p, 0), bend(*p, -stock)])
    faces = [(i, i+1, (i+3) % len(pts), (i+2) % len(pts)) for i in range(0, len(pts), 2)]
    mesh(root, "Cut edges", pts, faces, cut)
    foil = material("Peach foil", "ffc17e", 0.48, 0.22)
    for i, (inset, width, mat) in enumerate([
        (0.062, 0.030, foil), (0.158, 0.018, material("Lilac wash", "c493f0", 0.18, 0.12)),
        (0.295, 0.016, material("Mulberry ink", "9f59ae", 0.07, 0.15)),
        (0.345, 0.008, foil),
    ]):
        points = []
        ring = edge(inset)
        for a, b in zip(ring, ring[1:] + ring[:1]):
            for j in range(5 if min(x + w + h - y for x, y in (a, b)) <= span else 1):
                points.append(bend(*[(1-j/5)*x + j/5*y for x, y in zip(a, b)], 0.012))
        line(root, "Foil edge", points, width, mat, True)
    # A little line of brass pinpricks and small stars next to the missing corner.
    for i in range(5):
        x = -w + 1.91 + i * 0.136
        y = h - 0.52
        r = 0.065 if i == 0 else 0.027
        pts = [(x + r*cos(j*pi/2), y + 1.37*r*sin(j*pi/2), 0.019) for j in range(4)]
        mesh(root, "Spangle", pts, [(0, 1, 2, 3)], foil)
    # A deeper blue under the warm wood light keeps the card violet.
    ramp = front.node_tree.nodes["Color Ramp"].color_ramp
    ramp.elements[0].color = color("211251")
    ramp.elements[1].color = color("542893")
    if t.wide:
        root.location.y -= 0.16
        root.scale.y = 0.949
    else:
        root.rotation_euler.z = -0.013
        root.location.y += 0.042
        root.scale.x = 1.064
        root.scale.y = 1.008
    bpy.context.view_layer.update()

def puppets(t):
    s = t.scene
    for side, parent in enumerate(bunnies(s)):
        body = children(parent, "Dust bunny")[0]
        body.animation_data_clear()
        ears = sorted(children(body, "Ear"), key=lambda o: o.location.x)
        eyes = children(body, "Eye")
        pivot = bpy.data.objects.new("Blink", None)
        body.users_collection[0].objects.link(pivot)
        pivot.parent = body
        pivot.location = (0, -0.059, 0.396)
        pivot.rotation_euler.x = 0.16
        for eye in eyes:
            eye.animation_data_clear()
            eye.parent = pivot
            eye.location = (eye.location.x, 0, 0)
            eye.rotation_euler = (0, 0, 0)
        # The near bunny hears the brushes before the far one does.
        at = 135 if side else 146
        rest = body.rotation_euler.z
        for frame, flatten, tilt in [
            (1, 0, 0), (at, 0, 0), (at+6, -0.16, 0.044),
            (at+15, 1.19, -0.04), (at+24, 0.91, 0.024),
            (at+35, 1, 0), (219, 1, 0),
        ]:
            body.location = (0, -0.155 * flatten, 0.492 - 0.12 * flatten)
            body.scale = (1 + 0.062 * flatten, 1 - 0.298 * flatten, 1 - 0.232 * flatten)
            body.rotation_euler.z = rest + (-1 if side else 1) * tilt
            key(body, frame, "location", "scale", "rotation_euler")
        for i, ear in enumerate(ears):
            ear.animation_data_clear()
            twitch = 0.15 if not side and not i else (0.052 if not side else 0)
            for f, bend in [(1, 0), (9, 0), (16, twitch), (22, -twitch * 0.34), (31, 0),
                            (at+3, 0), (at+8, -0.075), (at+18+i*2, 1.13),
                            (at+27+i, 0.91), (at+36+i, 1), (219, 1)]:
                ear.rotation_euler.x = 0.23 + 0.17 * bend
                ear.rotation_euler.z = (1 if i == 0 else -1) * (0.349 + (0.79 if i else 0.73) * bend)
                key(ear, f, "rotation_euler")
        blink = 48 if side else 88
        for f, k in [(1, 1), (blink, 1), (blink+3, 0.11), (blink+5, 0.11), (blink+10, 1),
                     (at+8, 1), (at+12, 0.10), (at+19, 0.10), (at+24, 1), (219, 1)]:
            pivot.scale.y = k
            key(pivot, f, "scale")


def vacuum(t):
    s = t.scene
    bot = one(s, "Robot")
    bot.animation_data_clear()
    for puff in children(bot, "Dust puff"):
        remove_tree(puff)
    bot.rotation_euler.z = -0.12
    t.place(bot, *((715, 58, 103, 83) if t.wide else (355, 239, 61, 56)), 0.022)
    # A single broad headlight, a sensor turret, and an inset power glyph.
    cap = material("Ivory power mark", "fff1a9", 0.23, 0.57)
    mark = [(0.095 * cos(2.16 + i*4.99/28), 0.095 * sin(2.16 + i*4.99/28), 0.764) for i in range(29)]
    line(bot, "On", mark, 0.015, cap)
    line(bot, "Switch", [(0, 0.018, 0.764), (0, 0.134, 0.764)], 0.016, cap)
    # A short asymmetric turn as the bumper finds the edge, then brake.
    park = bot.location.copy()
    path = ([(31, -157, -0.30), (31, -157, -0.30), (20, -83, -0.27), (11, -39, -0.22),
             (-2, 1, -0.36), (1, -3, 0.09), (0, 0, -0.12), (0, 0, -0.12)] if t.wide else
            [(86, -3, -1.42), (86, -3, -1.42), (46, -2, -1.32), (21, -1, -1.0),
             (-1, 2, -0.22), (1, -2, 0.09), (0, 0, -0.12), (0, 0, -0.12)])
    px, py = t.screen(park)
    for frame, (x, y, turn) in zip((1, 117, 137, 149, 166, 180, 195, 219), path):
        bot.location = t.point(px+x, py+y, park.z)
        bot.rotation_euler.z = turn
        key(bot, frame, "location", "rotation_euler")
    bot["Dwell"] = list(park)
    for i, brush in enumerate(children(bot, "Whisk")):
        brush.animation_data_clear()
        for frame, phase in [(1, 0), (117, 0), (129, 0.39), (171, 2.81), (195, 3.67), (213, 3.91), (219, 3.91)]:
            brush.rotation_euler.z = phase * tau * (-1 if i else 1)
            key(brush, frame, "rotation_euler")
    light = one(s, "Headlight")
    light.data.animation_data_clear()
    light.data.color = (1, 0.55, 0.084)
    light.data.energy = 8 if t.wide else 4.5
    light.data.shadow_soft_size = 0.35


def main():
    assert Path(bpy.data.filepath).name == "sofa.blend", "Open the original sofa study"
    WORK.mkdir(parents=True, exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0
    for s in list(bpy.data.scenes):
        bpy.context.window.scene = s
        s.frame_set(1)
        t = Table(s)
        s.render.fps = 60
        s.frame_start, s.frame_end = 1, 219
        s.timeline_markers.clear()
        for f, name in zip(POSES, ("Deal", "Flop", "Turn", "River", "Parked")):
            s.timeline_markers.new(name, frame=f)
        for f, name in [(135, "Lilac ducks"), (146, "Peach ducks"), (166, "Brake")]:
            s.timeline_markers.new(name, frame=f)
        corner(t)
        puppets(t)
        arrange(t)
        vacuum(t)
        s.frame_set(219)
        s.render.filepath = "//review/" + t.layout + "-"
    bpy.context.window.scene = min(bpy.data.scenes, key=lambda scene: scene.render.resolution_x)
    bpy.ops.wm.save_as_mainfile(filepath=str(TABLE), compress=True, relative_remap=False)


if __name__ == "__main__":
    main()
