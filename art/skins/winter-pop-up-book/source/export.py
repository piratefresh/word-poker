"""One unlit GLB. Both cameras use a common UV bake and independent rigs."""

from pathlib import Path
import math
from math import tau, sin, cos
import sys
import bpy
import numpy as np
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build import Table, one, find, label, numbered, BOOK, WORK, POSES
from bake import banks, right_bank, parts
from glb import Model


def pixels(img):
    w, h = img.size
    a = np.empty((h, w, 4), np.float32)
    img.pixels.foreach_get(a.ravel())
    return np.rint(np.clip(a[::-1, :, :3] * 255, 0, 255)).astype(np.uint8)


def atlas(t, face="page"):
    # Each independently moving bank gets its own full-resolution patch. The
    # portrait west strip fits under the portrait page when turned sideways.
    turn = t.wide or face == "west"
    w, h = (1866, 862) if t.wide else (862, 1866)
    if face == "east":
        x, y = (1772, 890) if t.wide else (1772, 12)
        cx, cy, right, bottom = (1268, 193, 1856, 451) if t.wide else (598, 455, 862, 1210)
    elif face == "west":
        x, y = 10, 1848
        cx, cy, right, bottom = 0, 450, 190, 1210
    else:
        x, y = (892, 12) if t.wide else (10, 12)
        if not t.wide:
            w, h = 840, 1818
        cx, cy, right, bottom = 0, 0, w, h

    def uv(p):
        a, b = t.screen(p)
        u, v = a * w / t.w - cx, b * h / t.h - cy
        if turn:
            u, v = bottom - cy - v, u
        return ((x + u) / 2048, (y + v) / 2048)

    def pack(a):
        name = t.layout + ("-book" if face == "page" else "-wing")
        pic = pixels(bpy.data.images.load(str(WORK / (name + ".png"))))[cy:bottom, cx:right]
        if turn:
            pic = np.rot90(pic, -1)
        dh, dw, _ = pic.shape
        a[y - 8 : y + dh + 8, x - 8 : x + dw + 8] = np.pad(pic, ((8, 8), (8, 8), (0, 0)), mode="edge")

    return uv, pack


def page_mesh(t):
    # Bake the fixed POV on the two leaves, at their actual dihedral angle.
    # Subdivide so perspective interpolation moves print by <1 texel at the hinge.
    hinge = one(t.scene, "Night page")
    fold = t.screen(hinge.matrix_world.translation)[1]
    normal = hinge.matrix_world.to_3x3() @ Vector((0, 0, 1))
    uv, _ = atlas(t)
    data = []
    X = np.linspace(-0.3, t.w + 0.3, 1 + math.ceil(t.w / 26))
    Y = [
        *np.linspace(-0.3, fold, 1 + math.ceil(fold / 19)),
        *np.linspace(fold, t.h + 0.3, 1 + math.ceil((t.h - fold) / 30))[1:],
    ]
    prev = None
    for y in Y:
        row = []
        for x in X:
            p = t.point(x, y, 0.058)
            if y < fold:
                ray = p - t.eye
                p = t.eye + ray * (normal.dot(hinge.matrix_world.translation - t.eye) / normal.dot(ray))
            row.append((*p, *uv(p)))
        if prev:
            for i in range(1, len(X)):
                data.extend([prev[i - 1], row[i - 1], prev[i], prev[i], row[i - 1], row[i]])
        prev = row
    return np.asarray(data, dtype=np.float32)


def banks_mesh(t, right):
    uv, _ = atlas(t, "east" if right else "page" if t.wide else "west")
    data = []
    group = right_bank(t.scene)
    for o in sorted(banks(t.scene), key=lambda a: a.name):
        if (o in group) != right:
            continue
        pts = [o.matrix_world @ v.co for v in o.data.vertices]
        for tri in o.data.loop_triangles:
            for j in tri.vertices:
                p = pts[j]
                data.append((*p, *uv(p)))
    return np.array(data)


def star_mesh(model, s, mat):
    star = one(s, "Star hinge")
    vertices, fold, colors, faces = [], [], [], []
    for obj in star.children:
        m = obj.data
        dark = (1, 0.37, 0.041)
        gold = (1, 0.78, 0.14)
        foil = (1, 0.97, 0.64)
        for ti, tri in enumerate(m.loop_triangles):
            faces.append(tuple(range(len(vertices), len(vertices) + 3)))
            for vi in tri.vertices:
                x, y, z = m.vertices[vi].co
                color = foil if label(obj) == "Star foil" else gold if ti % 2 else dark
                colors.append(foil if x == y == 0 else color)
                vertices.append((x, y, z))
                fold.append(tuple(m.shape_keys.key_blocks[1].data[vi].co))
    return model.mesh("PleatedStar", mat, vertices, faces, rgb=colors, shapes={"Closed": fold})


def light_mesh(model, s, material):
    # One translucent draw. Four rings switch on in order, followed by the star foil.
    tree = one(s, "The big spruce")
    inv = tree.matrix_world.inverted()
    base, faces, colors, expanded, levels = [], [], [], [], []

    def ring(center, level, rows, count=14, twinkle=0):
        for j, (radius, alpha, rgb, z) in enumerate(rows):
            for i in range(count):
                angle = tau * i / count
                r = radius * (twinkle if i % 2 and twinkle else 1)
                index = len(base)
                base.append(tuple(center))
                levels.append(level)
                expanded.append(tuple(center + Vector((r * cos(angle), r * sin(angle), z))))
                colors.append((*rgb, alpha))
                if j:
                    nxt = index + 1 if i < count - 1 else index - count + 1
                    faces.extend([(index - count, index, nxt), (index - count, nxt, nxt - count)])

    for i, ob in enumerate(numbered(s, "Light")):
        level = numbered(s, "Bough").index(ob.parent.parent)
        centre = inv @ ob.matrix_world.translation + Vector((0, 0, 0.18))
        bulb = next(o for o in ob.children if label(o) == "Bulb")
        rgb = tuple(bulb.active_material.diffuse_color[:3])
        hot = tuple(0.28 + 0.72 * c for c in rgb)
        ring(
            centre,
            level,
            [
                (0.001, 1, (1, 0.99, 0.83), 0.01),
                (0.059, 1, hot, 0.005),
                (0.116, 1, hot, 0),
                (0.132, 0.61, rgb, 0),
                (0.196, 0.23, rgb, 0),
                (0.30, 0.085, rgb, 0),
                (0.402, 0, rgb, 0),
            ],
        )
        ring(
            centre + Vector((-0.028, 0.038, 0.02)),
            level,
            [(0.001, 1, (1, 1, 0.97), 0), (0.044, 1, (1, 1, 0.85), 0)],
            8,
        )
    top = inv @ one(s, "Star hinge").matrix_world.translation
    ring(
        top + Vector((0, 0, 0.22)),
        4,
        [
            (0.001, 0.19, (1, 0.94, 0.4), 0),
            (0.31, 0.15, (1, 0.66, 0.17), 0),
            (0.425, 0.31, (1, 0.55, 0.08), 0),
            (0.59, 0.1, (1, 0.29, 0.02), 0),
            (0.765, 0, (1, 0.45, 0.09), 0),
        ],
        24,
    )
    for ob in find(s, "Glint"):
        if ob not in tree.children_recursive:
            continue
        centre = inv @ ob.matrix_world.translation + Vector((0, 0, 0.12))
        ring(centre, 4, [(0.001, 1, (1, 0.95, 0.6), 0), (0.109, 1, (1, 0.95, 0.54), 0)], 8, 0.27)
    groups = np.array(levels)
    shapes = {f"Tier{i}": np.where((groups == i)[:, None], expanded, base) for i in range(5)}
    return model.mesh("Lamps", material, base, faces, rgb=colors, shapes=shapes)


def shade(t, right):
    # Fold shadows are vertex gradients fitted to the small banks. They open with
    # the actors instead of remaining printed on the empty preflop page.
    base, spread, colors, faces, streets = [], [], [], [], []
    s = t.scene

    def patch(street, x, y, rx, ry, z, ink, opacity):
        for j, (rad, a) in enumerate([(0.002, 1), (0.42, 0.83), (0.72, 0.31), (1, 0)]):
            for i in range(14):
                phi = i * tau / 14
                n = len(base)
                nxt = n + 1 if i < 13 else n - 13
                base.append(tuple(t.point(x, y, z)))
                spread.append(tuple(t.point(x + rad * rx * cos(phi), y - rad * ry * sin(phi), z)))
                colors.append((*ink, a * opacity))
                streets.append(street)
                if j:
                    faces.extend([(n - 14, n, nxt), (n - 14, nxt, nxt - 14)])

    cast = [
        *[(o, 0, 0.59, 1.64) for o in numbered(s, "Evergreen")],
        (one(s, "Snowman"), 0, 0.68, 1.38),
        (one(s, "The big spruce"), 2, 0.97, 2.50),
        (one(s, "Cottage"), 1, 1.12, 1.67),
        (one(s, "Cottage · neighbour"), 1, 1.10, 1.59),
        (one(s, "Letters"), 1, 0.46, 1.24),
    ]
    for o, j, w, h in cast:
        if (o.location.x > 0) != right:
            continue
        x, y = t.screen(o.location)
        k = o.scale.x * 49
        ink = (0.012, 0.022, 0.085)
        patch(j, x + k * 0.19, y - h * k * 0.29, w * k, h * k * 0.49, 0.233, ink, 0.40)
        patch(j, x + k * 0.053, y - 0.4, w * k, k * 0.26, 0.29, ink, 0.51)
        if label(o).startswith("Cottage"):
            patch(1, x - k * 0.45, y - k * 0.076, k * 0.75, k * 0.28, 0.315, (1, 0.48, 0.09), 0.41)
        if j == 2:
            patch(3, x, y - k * 0.05, k * 1.28, k * 0.38, 0.312, (1, 0.58, 0.11), 0.47)
    return base, spread, colors, faces, np.array(streets)


def flakes_mesh(model, t, mat, right, name):
    # Reuse the precise paper crystal in a single draw for each side of the spine.
    # Sample the Blender tumble, including the small delay between the two banks.
    s = t.scene
    s.frame_set(POSES[-1])
    snow = [o for o in numbered(s, "Snowflake") if (o.location.x > 0) == right]
    flakes = []
    faces, colors = [], []
    for o in snow:
        inv = o.matrix_world.inverted()
        for item in sorted(o.children_recursive, key=lambda a: a.name):
            if item.type != "MESH":
                continue
            me = item.data
            xf = inv @ item.matrix_world
            offset = len(flakes)
            for v in me.vertices:
                flakes.append((o, xf @ v.co))
                colors.append((1, 0.952, 0.797) if v.co.z > 0 else (0.54, 0.74, 0.98))
            for tri in me.loop_triangles:
                faces.append(tuple(i + offset for i in tri.vertices))
    seq = [137, 148, 158, 168, 181, 194, 207, 219]
    poses = {}
    for frame in seq:
        s.frame_set(frame)
        poses["Snow" + str(frame)] = [tuple(o.matrix_world @ p) for o, p in flakes]
    base = poses.pop("Snow137")
    shadow, spread, rgba, quads, streets = shade(t, right)
    start = len(base)
    for key in poses:
        poses[key].extend(shadow)
    for i, title in enumerate(["Trees", "Village", "Boughs", "Glow"]):
        poses[title] = base + np.where((streets == i)[:, None], spread, shadow).tolist()
    colors = [(*c, 1) for c in colors] + rgba
    faces.extend(tuple(v + start for v in tri) for tri in quads)
    mesh = model.mesh(name, mat, base + shadow, faces, rgb=colors, shapes=poses)
    return mesh, seq


def rig(model, t, mats):
    s = t.scene
    sky, _, foil, glow = mats
    prefix = "Wide" if t.wide else "Tall"
    s.frame_set(219)
    root = model.node(prefix, rotation=[-(2**-0.5), 0, 0, 2**-0.5])
    model.add("scenes", dict(name=t.layout.title(), nodes=[root]))

    def attach(name, parent, mesh, xf=None):
        return model.node(prefix + name, parent, xf, mesh=mesh)

    def animation(name):
        return model.add("animations", dict(name=prefix + name, channels=[], samplers=[]))

    perspective = dict(aspectRatio=t.w / t.h, yfov=2 * math.atan(0.5 * t.h / t.f), znear=1, zfar=80)
    camera = model.add("cameras", dict(name=prefix + "Camera", type="perspective", perspective=perspective))
    model.node(prefix + "Camera", root, s.camera.matrix_world, camera=camera)
    attach("Book", root, model.batch(prefix + "Book", sky, [page_mesh(t)]))
    wing = model.node(prefix + "Wing", root)
    hand = animation("Hand")
    # Pin the smaller gatefold at the top of the Raise panel's free space.
    scale = 0.535 if t.wide else 0.545
    center = (711, 137) if t.wide else (332, 371)
    to = (652, 151) if t.wide else (353, 301)
    pos = t.point(*to, 0.17) - t.point(*center, 0.17) * scale
    move = animation("Layout")
    # Seek this separate clip to 0 for the normal book, 1 for Raise,
    # or 2 for a spectator's empty page. The wide banner already fits.
    times = [0.0, 1.0, 2.0]

    def rest(x):
        k = 1.0 if t.wide else 0.745
        return tuple(t.point(x, 214, 0.16) * (1 - k)), (k,) * 3

    east, east_scale = rest(378)
    model.track(move, wing, "translation", times, [(0, 0, 0), tuple(pos), east])
    model.track(move, wing, "scale", times, [(1, 1, 1), (scale,) * 3, east_scale])
    for side, right, parent in [("West", False, root), ("East", True, wing)]:
        bank = model.batch(prefix + side + "Bank", sky, [banks_mesh(t, right)])
        obj = attach(side + "Bank", parent, bank)
        if not right and not t.wide:
            west, west_scale = rest(16)
            model.track(move, obj, "translation", [0.0, 1.0, 2.0], [(0, 0, 0), (0, 0, 0), west])
            model.track(move, obj, "scale", [0.0, 1.0, 2.0], [(1, 1, 1), (1, 1, 1), west_scale])
        mesh, seq = flakes_mesh(model, t, glow, right, prefix + side + "Fall")
        snow = attach(side + "Fall", parent, mesh)
        ks = [(4, 29), (44, 68), (78, 106), (118, 144)]
        times = sorted(set(seq + [1] + [f for k in ks for f in k]))
        weights = []
        for f in times:
            cr = [np.interp(f, seq, v) for v in np.eye(len(seq))[1:]]
            weights.append(cr + [min(1, max(0, (f - a) / (b - a))) for a, b in ks])
        model.track(hand, snow, "weights", [(f - 1) / 60 for f in times], weights)
    frames = list(range(1, 220))
    times = np.array([(i - 1) / 60 for i in frames])
    rows = []

    def actor(key, pivot, mesh, parent, relative=None):
        def transform():
            return relative.matrix_world.inverted() @ pivot.matrix_world if relative else pivot.matrix_world

        node = attach(key, parent, mesh, transform())
        rows.append((node, transform))
        return node

    s.frame_set(1)
    for i, p in enumerate(numbered(s, "Evergreen")):
        actor("Fir" + str(i + 1), p, model.assets["Frost" if i % 2 else "Pine"], wing if i >= 2 else root)
    groups = parts(s)
    nodes = {}
    for key, (pivot, _) in groups.items():
        if key in ("Pine", "Frost"):
            continue
        container = {"Flag": "Letters", "Wave": "Snowman"}.get(key)
        parent = wing if key in ("Letters", "Bakery", "PostOffice") else root
        nodes[key] = actor(
            key,
            pivot,
            model.assets[key],
            nodes.get(container, parent),
            groups[container][0] if container else None,
        )
    tree = groups["Tree"][0]
    star = actor("Star", one(s, "Star hinge"), model.assets["PleatedStar"], nodes["Tree"], tree)
    lamps = attach("Lamps", nodes["Tree"], model.assets["Lamps"])
    folds = one(s, "Folded star").data.shape_keys.key_blocks[1]
    bulbs = [[o for o in p.children_recursive if label(o) == "Light"] for p in numbered(s, "Bough")]
    values = {n: {"translation": [], "rotation": [], "scale": []} for n, _ in rows}
    foldvals, lights = [], []
    for f in frames:
        s.frame_set(f)
        for n, transform in rows:
            p, q, k = transform().decompose()
            if k.x < 0.002:
                k = Vector((0, 0, 0))
            values[n]["translation"].append(tuple(p))
            values[n]["rotation"].append((q.x, q.y, q.z, q.w))
            values[n]["scale"].append(tuple(k))
        foldvals.append([folds.value])
        lev = [max(max(o.scale.x for o in group) - 0.001, 0) for group in bulbs]
        lev.append(max(0, min(1, (f - 147) / 13)))
        lights.append(lev)
    values[star]["weights"] = foldvals
    values[lamps] = {"weights": lights}
    for n, tracks in values.items():
        for prop, track in tracks.items():
            data = np.array(track)
            # Retain both ends of a hold, and the exact duration even before the next street.
            changes = (np.abs(data[1:] - data[:-1]) > 1e-5).any(1)
            keep = np.r_[True, changes] | np.r_[changes, True]
            model.track(hand, n, prop, times[keep], data[keep])


def main():
    assert Path(bpy.data.filepath) == BOOK
    model = Model()
    page = np.full((2048, 2048, 3), 16, np.uint8)
    scenes = sorted(bpy.data.scenes, key=lambda s: s.render.resolution_x)
    for scene in scenes:
        bpy.context.window.scene = scene
        t = Table(scene)
        for face in ["page", "east"] if t.wide else ["page", "east", "west"]:
            atlas(t, face)[1](page)
    page_ink = model.material("Bookbinding", page, quality=2)
    village = model.material(
        "Letterpress", pixels(bpy.data.images.load(str(WORK / "props.png"))), quality=3
    )
    foil = model.material("Gold and snow")
    halo = model.material("Tree lights", alpha=True)
    with np.load(WORK / "village.npz") as data:
        for name, a in data.items():
            a[:, 4] = 1 - a[:, 4]
            model.batch(name, village, [a])
    bpy.context.window.scene = scenes[0]
    scenes[0].frame_set(219)
    star_mesh(model, scenes[0], foil)
    light_mesh(model, scenes[0], halo)
    for s in scenes:
        bpy.context.window.scene = s
        rig(model, Table(s), (page_ink, village, foil, halo))
    model.save(BOOK.with_suffix(".glb"))


if __name__ == "__main__":
    main()
