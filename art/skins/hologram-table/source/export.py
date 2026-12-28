"""Turn the authored Blender scene into a seekable unlit GLB with two fixed cameras."""

from pathlib import Path
from math import atan, ceil, cos, sin, tau
import sys
import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build import TABLE, WORK, Table, chips, color, label, one, placements
from bake import crop, socket_parts
from glb import Model


def pixels(img):
    w, h = img.size
    a = np.empty((h, w, 4), np.float32)
    img.pixels.foreach_get(a.ravel())
    return np.rint(np.clip(a[::-1, :, :3] * 255, 0, 255)).astype(np.uint8)


def illuminated(x, y, wide):
    # The upper rim passes behind thin nameplates in landscape, as does a
    # short stretch to the right. Leave both quiet, even at the win.
    if not wide:
        return 1.0
    def slope(v, a, b):
        return np.clip((v - a) / (b - a), 0, 1)
    top = np.maximum(slope(abs(x - 422), 230, 282), slope(y, 87, 116))
    right = np.maximum(slope(abs(y - 221), 28, 55), slope(x, 724, 691))
    return top * right


def glass(t):
    out = pixels(bpy.data.images.load(str(WORK / (t.layout + "-glass.png"))))
    h, w = out.shape[:2]
    y, x = np.ogrid[:h, :w]
    u, v = x * t.w / w, y * t.h / h
    # Keep colour in the shadows. Low-intensity bloom on the static lights
    # belongs in the atlas, not a pair of screen-size passes every frame.
    radiance = np.clip((out[:, :, 0].astype(float) - 114) / 134, 0, 1)
    blur = radiance
    for k in (1, 2, 4, 7, 11, 16):
        for d in (0, 1):
            blur = (2 * blur + np.roll(blur, k, d) + np.roll(blur, -k, d)) * 0.25
    value = out * 1.0 + blur[:, :, None] * [67, 23, 7]
    if t.wide:
        # The authored top light has a falloff of its own. Limit just the
        # luminous metal under the local player, leaving the glass untouched. Dim the reflection
        # through a folded seat without cutting a dark band across the table.
        for x in (245, 422, 598):
            cover = np.clip((54 - np.hypot(u - x, v - 55)) / 25, 0, 1)
            value *= 1 - (cover * 0.38)[:, :, None]
        distance = np.maximum(abs(v - 220) / 31, abs(u - 759) / 36)
        fade = np.clip((1.95 - distance) * 1.04, 0, 1)
        value *= 1 - (fade * (0.35 + 0.39 * radiance))[:, :, None]
    return np.uint8(np.clip(np.round(value), 0, 255))


def textures(model, tables):
    bed = np.zeros((2048, 2048, 3), np.uint8)
    sockets = np.zeros((1024, 1024, 3), np.uint8)
    for t in tables:
        pic = glass(t)
        if t.wide:
            pic = np.rot90(pic, -1)
        left = int(t.wide) * 1024
        bed[:, left:left + 1024] = np.pad(pic, ((24, 24), (50, 50), (0, 0)), mode="edge")
        for i in (0, 1):
            path = WORK / (t.layout + "-socket-" + str(i) + ".png")
            crop = pixels(bpy.data.images.load(str(path)))
            row, col = int(t.wide) * 512, i * 512
            sockets[row:row + 512, col:col + 512] = np.pad(crop, ((64, 64), (64, 64), (0, 0)), mode="edge")
    return (
        model.material("Claret · chassis & well", bed, 2),
        model.material("Copper · recessed lenses", sockets, 2),
        model.material("Engraving · solid"),
        model.material("Glass · projection", alpha=True),
    )


def structure(t):
    # Subdivide the glass top for precise fixed-camera texture interpolation.
    # Stepped bevels carry the projected edge around the cut corners.
    triangles = []
    chassis = one(t.scene, "Cut-corner chassis")
    xf = chassis.matrix_world
    def vertex(p):
        x, y = t.screen(p)
        a, b = x / t.w, y / t.h
        if t.wide:
            a, b = 1 - b, a
        u = 1024 * int(t.wide) + 50 + 924 * a
        v = 24 + 2000 * b
        return (*p, u / 2048, v / 2048)

    def net(n, m, fn):
        prev = None
        for j in range(m + 1):
            row = [vertex(fn(i / n, j / m)) for i in range(n + 1)]
            if prev:
                for i in range(1, len(row)):
                    triangles.extend([prev[i - 1], row[i - 1], prev[i], prev[i], row[i - 1], row[i]])
            prev = row

    background = t.eye - t.rot.col[2] * 43
    def well(u, v):
        ray = Vector(((u - 0.5) * (t.w + 2), (0.5 - v) * (t.h + 2), 0))
        return background + t.rot @ ray * (43 / t.f)
    net(1, 1, well)

    hull = next(o for o in chassis.children if label(o) == "Armour 8")
    coords = [v.co for v in hull.data.vertices]
    w = max(v.x for v in coords)
    h = max(v.y for v in coords)
    cut = w - max(v.x for v in coords if v.y > h - 0.01)
    for low, high in ((-h, -h + cut), (-h + cut, h - cut), (h - cut, h)):
        def slab(u, v):
            y = low + (high - low) * v
            x = (2 * u - 1) * (w - max(0, abs(y) - h + cut))
            return xf @ Vector((x, y, 0.012))
        net(ceil(4*w), ceil(2.7*(high-low)), slab)
    bevel = [(0.0, 0.012), (0.08, -0.09), (0.12, -0.39), (-0.12, -1.13)]
    for side in range(8):
        def perimeter(u, offset, z):
            a, b, c = w + offset, h + offset, cut + offset * 0.58
            ring = [(-a+c,-b), (a-c,-b), (a,-b+c), (a,b-c), (a-c,b), (-a+c,b), (-a,b-c), (-a,-b+c)]
            i, j = ring[side], ring[(side + 1) % 8]
            return Vector((i[0]*(1-u) + j[0]*u, i[1]*(1-u) + j[1]*u, z))
        n = ceil((perimeter(0, 0, 0) - perimeter(1, 0, 0)).length * 1.8)
        for edge, other in zip(bevel, bevel[1:]):
            net(n, 1, lambda u, v: xf @ perimeter(u, *edge).lerp(perimeter(u, *other), v))
    return np.asarray(triangles, np.float32)


def evaluated(objects, pivot, uv=None, shade=None):
    dg = bpy.context.evaluated_depsgraph_get()
    inv = pivot.matrix_world.inverted()
    buffers = []
    for ob in objects:
        if ob.type not in ("MESH", "CURVE"):
            continue
        evaluated = ob.evaluated_get(dg)
        mesh = evaluated.to_mesh()
        xf = evaluated.matrix_world
        local = inv @ xf
        points = [local @ v.co for v in mesh.vertices]
        if uv:
            data = [(*p, *uv(xf @ v.co)) for p, v in zip(points, mesh.vertices)]
        else:
            data = [(*p, *shade(ob, p)) for p in points]
        indices = np.asarray([tuple(tri.vertices) for tri in mesh.loop_triangles], dtype=int)
        if local.to_3x3().determinant() < 0:
            indices = indices[:, ::-1]
        if len(indices):
            buffers.append(np.array(data, dtype=np.float32)[indices.ravel()])
        evaluated.to_mesh_clear()
    return buffers


def socket(model, t, i, dock, material, key):
    x, y, k = crop(t, i)
    def uv(p):
        a, b = t.screen(p)
        return ((64 + (a - x) * k + i * 512) / 1024, (64 + (b - y) * k + int(t.wide) * 512) / 1024)
    return model.batch(key, material, evaluated(socket_parts(dock), dock, uv=uv))


def chase(model, t, mat, key):
    # Bake the shutter at the two nameplates into every section of the chase.
    obj = one(t.scene, "Gold chase")
    keys = obj.data.shape_keys.key_blocks
    base = np.array([tuple(v.co) for v in keys[0].data])
    xf = obj.matrix_world
    coords = np.array([t.screen(xf @ v.co) for v in keys[0].data])
    strength = np.broadcast_to(illuminated(*coords.T, t.wide), len(base))
    shape = {}
    for k in list(keys)[1:]:
        data = np.array([tuple(v.co) for v in k.data])
        shape[k.name] = base + (data - base) * strength[:, None]
    # The end catches sit above the LED channel. Leave their engraving visible.
    mask = (abs(base[:, 0]) < 0.90) & (abs(base[:, 1]) > (2.95 if t.wide else 5.97))
    faces = [tuple(tri.vertices) for tri in obj.data.loop_triangles if not mask[list(tri.vertices)].any()]
    rgb = np.array([color("ffdf70") if i % 4 in (1, 2) else color("ff9216") for i in range(len(base))])
    rgb[:, :3] *= 0.26 + 0.74 * strength[:, None]
    return model.mesh(key, mat, base, faces, rgb=rgb, shapes=shape)


def shade(ob, v):
    # Vertex-lit glass is single sided. It needs no environment lookup, lights
    # or postprocessing and the edge ink is readable through the front face.
    k = label(ob)
    x, y, z = v
    if k in ("Glass", "Cast amber"):
        if k == "Glass":
            top = max(0, min(1, z / 0.17 + 0.5))
            return (0.87 + top * 0.13, 0.032 + top * 0.085, 0.032 + top * 0.007, 0.94 - top * 0.14)
        high = z / 1.206 + 0.5
        return (1, 0.037 + 0.096 * high + 0.060 * x, 0.012 + 0.030 * high, 0.55 + 0.24 * high - 0.085 * x)
    if k == "W":
        return color("fffbd9" if z > 0.627 else "ffca61")
    if k == "W · shadow":
        return color("993111")
    if k == "Scan line":
        return (1.0, 0.48, 0.062, 0.77)
    if k in ("Edge", "Vertical seam"):
        return color("fff6b7" if z > 0 else "ffad35")
    if k == "Band":
        return color("ffda95" if z > 0 else "ff5438")
    if k == "Chip insert":
        return color("ff8e54" if "ff9234" in ob.active_material.name else "fff0a9")
    return color("fff3ae")


def assembly(model, t, solid, glass):
    block = one(t.scene, "W · projection")
    scan = one(t.scene, "Scan carriage")
    def merged(name, material, children, root):
        return model.batch(name, material, evaluated(children, root, shade=shade), uv=False)
    parts = list(block.children_recursive)
    # Solid W and wire. Transparent faces never write depth.
    wire = [o for o in parts if label(o) not in {"Cast amber", "Scan line"}]
    merged("Letter", solid, wire, block)
    merged("Amber", glass, [one(t.scene, "Cast amber")], block)
    merged("Scan", glass, scan.children, scan)
    coin = chips(t.scene)[0]
    # Sort the rim inserts after the red glass within a draw.
    shell = sorted(coin.children, key=lambda o: {"Glass": 0, "Band": 1}.get(label(o), 2))
    merged("Chip", glass, shell, coin)


def glints(model, axis, key, mat):
    # Three independently timed four-point glints in a single opaque draw.
    stars = sorted((o for o in axis.children if label(o) == "Glint"), key=lambda o: o.name)
    vertices, faces, ranges = [], [], []
    for star in stars:
        start = len(vertices)
        vertices.extend([tuple(star.location)] * len(star.data.vertices))
        faces.extend(tuple(v + start for v in tri.vertices) for tri in star.data.loop_triangles)
        ranges.append(slice(start, len(vertices)))
    points = np.asarray(vertices)
    shapes = {}
    for i, (span, star) in enumerate(zip(ranges, stars)):
        shape = points.copy()
        rot = star.rotation_euler.to_matrix()
        shape[span] += [tuple(rot @ v.co) for v in star.data.vertices]
        shapes["Glint" + str(i + 1)] = shape
    mesh = model.mesh(key, mat, points, faces, rgb=[color("fff3ae")] * len(points), shapes=shapes)
    return stars, mesh


def mist(model, mat, left):
    # A single tapered shaft and local glow under each floating object. Keep
    # the complete envelope inside the collar and include it in the clearance proof.
    vertices, colors, faces = [], [], []
    # A soft pool on a disc behind the glass, in the same draw as its shaft.
    tilt = 0.71 if left else 0.965
    basis = Matrix.Rotation(tilt, 3, "X")
    height = 1 if left else 0.69
    radius = 1.12 if left else 0.97
    for j, (r, a) in enumerate([(0, 0.61), (0.38, 0.54), (0.59, 0.32), (0.75, 0.145), (0.89, 0.038), (1, 0)]):
        for i in range(32):
            angle = tau * i / 32
            p = basis @ Vector((cos(angle) * r * radius, sin(angle) * r * radius, -0.62))
            p.z += height
            vertices.append(tuple(p))
            colors.append((*color("ff6533" if left else "ff3823")[:3], a))
            if j:
                k = len(vertices) - 1
                m = j * 32 + (i + 1) % 32
                faces.append((k-32, k, m))
                if j > 1:
                    faces.append((k-32, m, m-32))
    discs = len(vertices)
    for radius, z, rgb, alpha in [
        (0.37, -0.019, "ffda7e", 0.73), (0.50, 0.095, "ff9c24", 0.52),
        (0.73, 0.44, "ff6313", 0.21), (0.88, 0.93, "ff3b0c", 0.060),
        (0.93, 1.53 if left else 1.23, "ff360c", 0.0),
    ]:
        for i in range(41):
            angle = i / 40 * tau
            k = len(vertices)
            vertices.append((radius * cos(angle), radius * sin(angle), z))
            colors.append((*color(rgb)[:3], alpha * (1 if i % 5 == 0 else 0.63)))
            if i and k > discs + 41:
                faces.extend([(k-42, k-41, k), (k-42, k, k-1)])
    lifted = np.array(vertices)
    lifted[:discs, 2] += 1.0
    model.mesh("AmberMist" if left else "RubyMist", mat, vertices, faces, rgb=colors,
               shapes={"Rise": lifted})


def rig(model, t, mats):
    s = t.scene
    s.frame_set(1)
    prefix = "Wide" if t.wide else "Tall"
    bed, base, solid, translucent = mats
    root = model.node(prefix, rotation=[-(2**-0.5), 0, 0, 2**-0.5])
    model.add("scenes", dict(name=t.layout.title(), nodes=[root]))
    perspective = dict(aspectRatio=t.w / t.h, yfov=2 * atan(0.5 * t.h / t.f), znear=1, zfar=80)
    camera = model.add("cameras", dict(name=prefix + "Camera", type="perspective", perspective=perspective))
    model.node(prefix + "Camera", root, s.camera.matrix_world, camera=camera)
    clip = model.add("animations", dict(name=prefix + "Hand", channels=[], samplers=[]))
    layout = model.add("animations", dict(name=prefix + "Layout", channels=[], samplers=[]))
    deck = model.batch(prefix + "Console", bed, [structure(t)])
    model.node(prefix + "Console", root, mesh=deck)
    gold = chase(model, t, solid, prefix + "Gold")
    bands = model.node(prefix + "Gold", root, one(s, "Gold chase").matrix_world, mesh=gold)
    model.track(clip, bands, "weights", [(123 + 8.5 * i) / 60 for i in range(9)], np.eye(9)[:, 1:])

    animated, bursts, halos = [], [], []
    def joint(name, parent, ob, mesh=None):
        node = model.node(prefix + name, parent, ob.matrix_local, **({"mesh": mesh} if mesh is not None else {}))
        if ob.animation_data:
            animated.append((node, ob, []))
        return node

    for i, (dock_name, stem) in enumerate([("Letter projector", "West"), ("Chip projector", "East")]):
        dock = one(s, dock_name)
        lens = socket(model, t, i, dock, base, prefix + stem + "Base")
        parent = joint(stem + "Base", root, dock, lens)
        if i:
            # The normal position also clears the sitting-out banner.
            normal, small = placements(t.wide)[1:]
            pos = t.point(*small[:2], 0.055)
            model.track(layout, parent, "translation", [0.0, 1.0, 2.0], [tuple(dock.location), tuple(pos), tuple(dock.location)])
            model.track(layout, parent, "scale", [0.0, 1.0, 2.0], [(v,)*3 for v in (normal[2], small[2], normal[2])])
        axis = one(s, "Stack axis" if i else "Prism axis")
        fixed = joint(stem + "Beam", parent, axis, model.assets["RubyMist" if i else "AmberMist"])
        if i:
            for j, disc in enumerate(chips(s)):
                joint("Chip" + str(j + 1), fixed, disc, model.assets["Chip"])
        else:
            block = joint("Letter", fixed, one(s, "W · projection"), model.assets["Letter"])
            model.node(prefix + "Glass", block, mesh=model.assets["Amber"])
            joint("Scan", block, one(s, "Scan carriage"), model.assets["Scan"])
        key = prefix + stem + "Glints"
        stars, spark = glints(model, axis, key, solid)
        bursts.append((model.node(key, fixed, mesh=spark), stars, []))
        halos.append((fixed, []))

    letter, discs = one(s, "W · projection"), chips(s)[2:]

    for f in range(1, 220):
        s.frame_set(f)
        for _, stars, values in bursts:
            values.append([star.scale.x for star in stars])
        halos[0][1].append([letter.location.z - 1.0])
        halos[1][1].append([sum(disc.scale.x for disc in discs) * 0.172])
        for _, ob, values in animated:
            a, b, c = ob.matrix_local.decompose()
            values.append((tuple(a), (b.x, b.y, b.z, b.w), tuple(c)))
    for node, values in halos + [(n, v) for n, _, v in bursts]:
        model.track(clip, node, "weights", np.arange(219) / 60, values)
    for node, ob, values in animated:
        for track, data in zip(("translation", "rotation", "scale"), zip(*values)):
            model.track(clip, node, track, np.arange(219) / 60, data)
    print(prefix, model.triangles, "triangles so far", flush=True)


def main():
    assert Path(bpy.data.filepath) == TABLE
    model = Model()
    tables = []
    for scene in sorted(bpy.data.scenes, key=lambda v: v.render.resolution_x):
        bpy.context.window.scene = scene
        scene.frame_set(1)
        tables.append(Table(scene))
    mats = textures(model, tables)
    bpy.context.window.scene = tables[0].scene
    tables[0].scene.frame_set(1)
    assembly(model, tables[0], *mats[2:])
    for left in [False, True]:
        mist(model, mats[-1], left)
    for table in tables:
        bpy.context.window.scene = table.scene
        rig(model, table, mats)
    model.save(TABLE.with_suffix(".glb"))


if __name__ == "__main__":
    main()
