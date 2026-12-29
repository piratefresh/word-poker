"""Pack the Blender rig as two fixed, baked cameras with shared articulated meshes."""
from pathlib import Path
from math import atan, sin, cos, tau, pi
import sys
import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build import TABLE, WORK, Table, children, color, label, one, parts
from bake import pieces, stamp, surfaces
from glb import Model


def read(name):
    image = bpy.data.images.load(str(WORK / (name + ".png")))
    w, h = image.size
    data = np.empty((h, w, 4), np.float32)
    image.pixels.foreach_get(data.ravel())
    return np.rint(np.clip(data[::-1] * 255, 0, 255)).astype(np.uint8)


def padding(sheet):
    # Extend the opaque texels through the transparent gutter before JPEG
    # encoding. The cast uses full geometry and needs no alpha texture.
    rgb = sheet[:, :, :3].copy()
    opaque = sheet[:, :, 3] > 95
    for _ in range(12):
        for step in (-1, 1):
            for axis in (0, 1):
                edge = ~opaque & np.roll(opaque, step, axis)
                if np.any(edge):
                    y, x = np.where(edge)
                    rgb[y, x] = rgb[(y-step) % len(rgb) if axis == 0 else y,
                                     (x-step) % len(rgb) if axis == 1 else x]
                    opaque[edge] = True
    return rgb


def room_colors(t):
    src = read(t.layout + "-room")[:, :, :3]
    height, width = src.shape[:2]
    y, x = np.ogrid[:height, :width]
    u, v = x * t.w / width, y * t.h / height
    # Keep the velvet shadow continuous across the seats and feather the
    # three bright strokes that would run behind translucent nameplates.
    def zone(cx, cy, rx, ry, feather):
        f = np.maximum((abs(u-cx) - rx) / feather, (abs(v-cy) - ry) / feather)
        a = np.clip(1-f, 0, 1)
        return a*a*(3-2*a)
    if t.wide:
        shade = np.maximum(zone(424, 87, 218, 25, 32), zone(767, 221, 40, 16, 26))
    else:
        shade = np.maximum(zone(195, 175, 165, 18, 27), zone(195, 492, 46, 30, 42))
    brightness = np.maximum(src[:, :, 0], src[:, :, 2] * 0.71)
    falloff = 1 - shade * (0.13 + 0.62 * np.clip((brightness - 78) / 100, 0, 1))
    return np.uint8(np.round(src * falloff[:, :, None]))


def materials(model, views):
    room = np.zeros((2048, 2048, 3), np.uint8)
    for t in views:
        pic = room_colors(t)
        if t.wide:
            pic = np.rot90(pic, -1)
        left = 1024 * int(t.wide)
        room[:, left:left + 1024] = np.pad(pic, ((24, 24), (50, 50), (0, 0)), mode="edge")
    return (
        model.material("Walnut and iris · fixed lighting", room),
        model.material("Lost and found · softbox", padding(read("cast"))),
        model.material("Brushes · baked", None),
        model.material("Contact and headlamp", alpha=True),
    )


def triangles(ob, transform, vertex, divide=False):
    dg = bpy.context.evaluated_depsgraph_get()
    obj = ob.evaluated_get(dg)
    m = obj.to_mesh()
    if divide:
        # Limit perspective interpolation error on the two long unprinted
        # faces. Leave the small diagonal strips of the paper curl intact.
        bm = bmesh.new()
        bm.from_mesh(m)
        bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=0.0001)
        for axis in (0, 1):
            n = Vector()
            n[axis] = 1
            for value in np.arange(-6.6, 6.7, 0.49):
                bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces],
                                       dist=0.0001, plane_co=n*value, plane_no=n)
        bm.to_mesh(m)
        bm.free()
    coords = np.asarray([vertex(transform @ p.co) for p in m.vertices], dtype="f")
    faces = np.asarray([tuple(tri.vertices) for tri in m.loop_triangles])
    result = coords[faces.ravel()]
    obj.to_mesh_clear()
    return result


def terrain(model, t, root, prefix, bed):
    def vertex(p):
        x, y = t.screen(p)
        u, v = x / t.w, y / t.h
        if t.wide:
            u, v = 1 - v, u
        return *p, (int(t.wide)*1024+50+924*u)/2048, (24+2000*v)/2048

    # A fixed backdrop for the out-of-focus furniture. Keep the bent paper
    # itself and the lost objects as meshes, including the real rolled lip.
    def bg(u, v):
        camera = Vector(((u-0.5)*(t.w+2), (0.5-v)*(t.h+2), -t.f))
        return vertex(t.eye + t.rot @ camera * (49 / t.f))
    room = [np.array([bg(a, b) for a, b in [(0, 0), (0, 1), (1, 1), (1, 1), (1, 0), (0, 0)]])]
    for part in ("Violet linen", "Cut edges", "Face of the card"):
        ob = one(t.scene, part)
        room.append(triangles(ob, ob.matrix_world, vertex, part != "Cut edges"))
    stage = model.batch(prefix + "Room", bed, room)
    model.node(prefix + "Room", root, mesh=stage)
    data = [triangles(ob, ob.matrix_world, vertex) for parent in t.scene.objects
            if parent.get("StaticProp") for ob in surfaces(parent)]
    prop = model.batch(prefix + "Keepsakes", bed, data)
    model.node(prefix + "Keepsakes", root, mesh=prop)


def cast(model, scene, ink, metal):
    for i, (name, holder, omit) in enumerate(pieces(scene)):
        basis = stamp(name, i)

        def vertex(p):
            x, y, z = basis @ p
            assert abs(x - 2*(i % 4) + 3) < 1 and abs(y - 3 + 2*(i // 4)) < 1, (name, x, y)
            return *p, 0.5 + x/8, 0.5 - y/8

        inv = holder.matrix_world.inverted()
        data = [triangles(o, inv @ o.matrix_world, vertex) for o in surfaces(holder, omit)]
        model.batch(name, ink, data)
    brush = children(one(scene, "Robot"), "Whisk")[0]
    inv = brush.matrix_world.inverted()
    model.batch("Whisk", metal, [
        triangles(o, inv @ o.matrix_world, lambda p: (*p, *color("98adbc")[:3]))
        for o in surfaces(brush)
    ], uv=False)

def pool(model, mat, name, rx, ry, z, offset=0, lamp=False):
    """Small feathered patches of light at floor height. Never a fullscreen pass."""
    verts, faces, colors = [], [], []

    def fan(x, y, width, depth, shade, stops):
        n = 24
        k = len(verts)
        for level, (r, alpha) in enumerate(stops):
            for j in range(n):
                a = tau*j/n
                p = (x + r * width * cos(a), y + r * depth * sin(a), z)
                if name == "WaxShade":
                    p = (p[0], -p[2], p[1])
                verts.append(p)
                colors.append((*color(shade)[:3], alpha))
                if level:
                    u = k + level*n + j
                    v = k + level*n + (j+1) % n
                    faces.append((u-n, u, v))
                    if level > 1:
                        faces.append((u-n, v, v-n))
    fan(0, offset, rx, ry, "1e082d", [(0, 0.85), (0.45, 0.66), (0.68, 0.38),
                                           (0.84, 0.15), (1.0, 0)])
    if lamp:
        fan(0, -1.04, 0.94, 0.49, "ffad38", [(0, 0.72), (0.34, 0.51), (0.58, 0.22),
                                                (0.8, 0.08), (1, 0)])
    model.mesh(name, mat, verts, faces, rgb=colors)


def rig(model, t, bed):
    s = t.scene
    s.frame_set(1)
    prefix = "Wide" if t.wide else "Tall"
    root = model.node(prefix, rotation=[-(2**-0.5), 0, 0, 2**-0.5])
    model.add("scenes", dict(name=t.layout.title(), nodes=[root]))
    perspective = dict(aspectRatio=t.w / t.h, yfov=2 * atan(0.5 * t.h / t.f), znear=1, zfar=80)
    camera = model.add("cameras", dict(name=prefix + "Camera", type="perspective", perspective=perspective))
    model.node(prefix + "Camera", root, s.camera.matrix_world, camera=camera)
    clip = model.add("animations", dict(name=prefix + "Hand", channels=[], samplers=[]))
    layout = model.add("animations", dict(name=prefix + "Layout", channels=[], samplers=[]))
    terrain(model, t, root, prefix, bed)
    animated = []
    def joint(name, parent, ob, asset=None):
        props = {"mesh": model.assets[asset]} if asset else {}
        node = model.node(prefix + name, parent, ob.matrix_local, **props)
        if ob.animation_data:
            animated.append((node, ob, []))
        return node

    def variant(node, poses):
        for attr, values in zip(("translation", "rotation", "scale"), zip(*poses)):
            model.track(layout, node, attr, [0.0, 1.0, 2.0], values)

    for name, parent in parts(s).items():
        bunny = name in ("Peach", "Lilac")
        pivot = joint(name + "Anchor", root, parent, None if bunny else name)
        poses = [list(parent[x]) for x in ("Play", "Raise", "Watch")]
        variant(pivot, [(p[:3], p[3:7], p[7:]) for p in poses])
        shadow = "LintShade" if bunny else ("GlassShade" if name == "Marble" else "WaxShade")
        model.node(prefix + name + "Shadow", pivot, mesh=model.assets[shadow])
        if bunny:
            body = children(parent, "Dust bunny")[0]
            head = joint(name + "Face", pivot, body, name)
            for i, ear in enumerate(sorted(children(body, "Ear"), key=lambda o: o.location.x)):
                joint(name + "Ear" + str(i), head, ear, name + "Ear" + str(i))
            joint(name + "Eyes", head, children(body, "Blink")[0], name + "Eyes")

    bot = one(s, "Robot")
    drive = model.node(prefix + "Course", root)
    # On its side the preset controls occupy most of the right edge. Move
    # the entire track up the gap, so even an interrupted win clears them.
    if t.wide:
        k = 0.601
        park = Vector(bot["Dwell"])
        delta = t.point(681, 67, park.z) - park * k
        model.track(layout, drive, "translation", [0, 1, 2], [(0,)*3, tuple(delta), (0,)*3])
        model.track(layout, drive, "scale", [0, 1, 2], [(1,)*3, (k,)*3, (1,)*3])
    robot = joint("Vacuum", drive, bot, "Vacuum")
    for i, brush in enumerate(children(bot, "Whisk")):
        joint("Brush" + str(i), robot, brush, "Whisk")
    model.node(prefix + "Headlamp", robot, mesh=model.assets["WarmFloor"])
    for frame in range(1, 220):
        s.frame_set(frame)
        for _, ob, data in animated:
            a, b, c = ob.matrix_local.decompose()
            data.append((tuple(a), (b.x, b.y, b.z, b.w), tuple(c)))
    for node, ob, data in animated:
        for track, values in zip(("translation", "rotation", "scale"), zip(*data)):
            model.track(clip, node, track, np.arange(219)/60, values)
    print(prefix, model.triangles, "unique triangles so far", flush=True)


def main():
    assert Path(bpy.data.filepath) == TABLE
    model = Model()
    views = []
    for s in sorted(bpy.data.scenes, key=lambda s: s.render.resolution_x):
        bpy.context.window.scene = s
        s.frame_set(1)
        views.append(Table(s))
    bed, ink, metal, alpha = materials(model, views)
    bpy.context.window.scene = views[0].scene
    cast(model, views[0].scene, ink, metal)
    pool(model, alpha, "WarmFloor", 1.19, 1.15, 0.016, -0.04, True)
    pool(model, alpha, "LintShade", 0.75, 0.64, 0.006, -0.15)
    pool(model, alpha, "GlassShade", 0.75, 0.74, 0.009, -0.14)
    pool(model, alpha, "WaxShade", 0.37, 1.75, -0.21, 0.03)
    for t in views:
        bpy.context.window.scene = t.scene
        rig(model, t, bed)
    model.save(TABLE.with_suffix(".glb"))


if __name__ == "__main__":
    main()
