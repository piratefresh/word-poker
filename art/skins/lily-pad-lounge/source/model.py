"""Export the fixed cameras, water, leaf occluders, articulated koi and the lotus win."""
import sys
from pathlib import Path
from math import atan, cos, sin, pi, tau

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pond import TABLE, Table, cast, find, label, one, petal_joints, stamp, views
sys.path.insert(0, str(TABLE.parents[1] / "soup-of-the-day/source"))
from export import padding, read, triangles, grid
from glb import Model
from build import color


def paints(model):
    pond = np.zeros((2048, 2048, 3), np.uint8)
    for i, name in enumerate(("portrait", "landscape")):
        pic = read(name)[:, :, :3]
        if i:
            pic = np.rot90(pic, -1)
        pond[:, 1024*i:1024*(i+1)] = np.pad(pic, ((24, 24), (50, 50), (0, 0)), mode="edge")
    return (model.material("Pond", pond), model.material("Silk and petals", padding(read("cast"))),
            model.material("Sunlight", alpha=True), model.material("Sun dust"))


def water_uv(t, x, y):
    u, v = x / t.w, y / t.h
    if t.wide:
        u, v = 1-v, u
    return (1024*int(t.wide) + 50 + 924*u)/2048, (24 + 2000*v)/2048


def surface(model, t, root, prefix, paint):
    # A thin layer of the same pond light crosses the backs of the fish. The
    # leaf casts a deeper shadow over the last few centimetres at the rim.
    leaf = one(t.scene, "Lily pad")
    rim = next(o for o in leaf.children if label(o) == "Leaf · folded edge")
    n = len(rim.data.vertices) // 6
    contour = np.array([t.screen(rim.matrix_world @ v.co) for v in rim.data.vertices[n:2*n]])
    a = np.roll(contour, 1, axis=0)
    d = contour-a
    dd = (d*d).sum(axis=1)
    pts, uv, faces, tint = [], [], [], []
    top, bottom, nx, ny = (0, 251, 78, 24) if t.wide else (162, 533, 37, 35)
    for j in range(ny+1):
        y = bottom - (bottom-top)*j/ny
        for i in range(nx+1):
            x = t.w*i/nx
            p = (x,y) - a
            f = np.clip((p*d).sum(axis=1)/dd, 0., 1.)
            dist = np.linalg.norm(p - d*f[:,None], axis=1).min()
            shade = np.exp(-(dist/15)**2)
            k = len(pts)
            pts.append(tuple(t.point(x, y, -.5)))
            uv.append(water_uv(t, x, y))
            tint.append((1-.65*shade,1-.53*shade,1-.18*shade,.105+.45*shade))
            if i and j:
                faces.extend([(k-nx-2,k-nx-1,k), (k-nx-2,k,k-1)])
    sheet = model.mesh(prefix+"Surface", paint, pts, faces, uv=uv, rgb=tint)
    model.node(prefix+"Surface", root, mesh=sheet)

    # The Raise slider is translucent. Let it reflect the still pond while the
    # koi continues behind it. Fade the reflection into the open water.
    # A fixed-width panel reaches further into the 667-point landscape view.
    # Keep the narrower reflection on larger phones so the koi reaches the panel.
    if t.wide:
        reflection(model, t, root, prefix+"Raise", paint, 719, 48, bottom)
        reflection(model, t, root, prefix+"NarrowRaise", paint, 686, 48, bottom)
    else:
        reflection(model, t, root, prefix+"Raise", paint, 266, 402, bottom)


def reflection(model, t, root, name, paint, x0, y0, bottom):
    pts, uv, faces, tint = [], [], [], []
    for j, y in enumerate([bottom, y0, y0-16]):
        for i, x in enumerate([x0-16, x0, t.w]):
            k = len(pts)
            pts.append(tuple(t.point(x, y, -.45)))
            uv.append(water_uv(t, x, y))
            tint.append((1, 1, 1, float(i > 0 and j < 2)))
            if i and j:
                faces.extend([(k-4, k-3, k), (k-4, k, k-1)])
    mesh = model.mesh(name, paint, pts, faces, uv=uv, rgb=tint)
    model.node(name, root, mesh=mesh, scale=[0, 0, 0])


def terrain(model, t, prefix, root, paint):
    def vertex(p):
        return *p, *water_uv(t, *t.screen(p))

    def bed(u, v):
        ray = Vector(((u-0.5)*(t.w+2), (0.5-v)*(t.h+2), -t.f))
        return vertex(t.eye + t.rot @ ray * (48/t.f))

    # The water is behind the fish. The original notched rim, pads and petals write
    # depth in front of them. Keep both in one draw with the same baked lighting.
    parts = [grid(1, 1, bed)]
    for ob in t.scene.objects:
        if label(ob) not in ("Leaf · folded edge", "Floating pink", "Reed", "Sepal"):
            continue
        pts = triangles(ob, ob.matrix_world, lambda p: tuple(p))
        # Split long faces to keep camera UVs registered across the large flat leaf.
        small, big = [], pts.reshape(-1, 3, 3)
        while len(big):
            long = np.linalg.norm(big - np.roll(big, 1, axis=1), axis=2).max(axis=1) > 1.25
            small.append(big[~long])
            a, b, c = big[long].transpose(1, 0, 2)
            ab, bc, ca = (a+b)/2, (b+c)/2, (c+a)/2
            big = np.stack(((a,ab,ca), (b,bc,ab), (c,ca,bc), (ab,bc,ca))).transpose(0,2,1,3).reshape(-1,3,3)
        parts.append(np.array([vertex(Vector(p)) for p in np.concatenate(small).reshape(-1,3)]))
    batch = model.batch(prefix+"Pond", paint, parts)
    model.node(prefix+"Pond", root, mesh=batch)


def tile(name, parts):
    basis = stamp(name)
    if name == "Pearl":
        # The star inlay and specular fleck were already painted onto the shell.
        parts = [(ob, xf) for ob, xf in parts if label(ob) == "Pearl"]
    def vertex(p):
        x, y, _ = basis @ p
        return *p, x/2048, 1-y/2048
    data = np.concatenate([triangles(ob, xf, vertex) for ob, xf in parts])
    pts, indices = np.unique(data, axis=0, return_inverse=True)
    return pts[:, :3], indices.ravel(), pts[:, 3:]


def stroke_shapes(pts):
    x, y, z = pts.T
    # The study's koi was sculpted mid-stroke. Uncurl its spine first, including
    # the fan. The paint stays attached to the original patches and fin rays.
    centre = np.interp(y, [-1.27,-1.195,-.982,-.77,-.525,-.25,.013,.22,.48,.72,.952,1.77],
                       [0,-.1,-.15,-.169,-.16,-.11,-.025,.092,.201,.268,.24,.025])
    x = x - centre
    rest = np.column_stack((x, y, z))
    # Two quadrature shapes give a continuous travelling wave. Increase the
    # amplitude down the spine and feather the fins in the opposite direction.
    length = np.clip((y + 1.27) / 3.06, 0, 1)
    amp = .035 + .49*length**2.7
    phase = -5.8*length
    fin = np.clip((np.abs(x)-.42)*3, 0, 1) * (y < .21)
    shapes = {}
    for key, offset in (("Stroke", 0), ("Recovery", pi/2)):
        sway = amp*np.sin(phase+offset)
        slope = (.432*length**1.7*np.sin(phase+offset) - 1.895*amp*np.cos(phase+offset))
        shapes[key] = rest + np.column_stack((sway, -x*slope*.68 + .06*fin*sin(offset), .09*fin*cos(offset)))
    # The tail trails a turn while the snout points into it.
    bend = np.clip((y+.62)/2.38, 0, 1)
    shapes["Turn"] = rest + np.column_stack((.94*bend**2, -.68*x*bend, np.zeros_like(z)))
    shapes["Curl"] = rest + np.column_stack((np.zeros_like(z), -.25*bend**3, np.zeros_like(z)))
    return rest, shapes


def fish(model, paint, name, geom):
    pts, idx, uv = geom
    rest, shapes = stroke_shapes(pts)
    z = pts[:, 2]
    tint = np.array([.86, .94, 1.]) * (.84 + .16*np.clip((z+.03)/.24, 0, 1))[:, None]
    model.mesh(name, paint, rest, idx, uv=uv, rgb=tint, shapes=shapes)


def petals(model, s, paint, items):
    joints = petal_joints(s)
    coords, tex, indices, colours = [], [], [], []
    count = 0
    for i, joint in enumerate(joints):
        p, idx, uv = items[f"Petal{i}"]
        # Pink reflected light in the cups, cooler edges in the shade.
        light = .88 + .12*sin(joint.rotation_euler.z + .6)
        rim = np.clip((p[:,0]+.08)/1.07, 0, 1)
        tint = np.array([.73, .16, .29]) + rim[:, None]**2*[.27, .84, .71]
        crease = 1 - .36 * np.clip((np.abs(p[:,1])-.14)/.24, 0, 1)
        colours.append(tint * light * crease[:,None])
        coords.append(np.column_stack((p, np.ones(len(p)))))
        indices.extend(idx + count)
        tex.append(uv)
        count += len(p)

    def pose(frame):
        s.frame_set(frame)
        return np.concatenate([p @ np.array(j.matrix_local @ j.children[0].matrix_local).T
                               for p, j in zip(coords, joints)])[:, :3]
    base = pose(1)
    shapes = {str(f): pose(f) for f in BLOOM[1:]}
    model.mesh("Bloom", paint, base, indices, uv=np.concatenate(tex), rgb=np.concatenate(colours), shapes=shapes)


BLOOM = [1, 8, 12, 16, 19, 22, 25, 29, 33]


def light(model, paint):
    """Soft penumbra below each swimmer, a pair of fine bow waves and the pearl glow."""
    def layer(name, strips):
        pts, faces, rgba = [], [], []
        for start, end, count, radii in strips:
            for i in range(count+1):
                a = start + (end-start)*i/count
                for j, (rx, ry, cx, cy, z, tint, alpha) in enumerate(radii):
                    k = len(pts)
                    pts.append((cx+rx*cos(a), cy+ry*sin(a), z))
                    edge = sin(pi*i/count)**.75 if end-start < 6 else 1.
                    rgba.append((*color(tint)[:3], alpha*edge))
                    if i and j:
                        prev = k-len(radii)
                        faces.append((prev-1, prev, k))
                        if j > 1 or radii[0][0]:
                            faces.append((prev-1, k, k-1))
        model.mesh(name, paint, pts, faces, rgb=rgba)
    layer("Halo", [(0, tau, 36, [(r,r,0,0,.56,"ffb735",a) for r,a in
                               [(0,.03),(.39,.03),(.49,.38),(.63,.21),(.88,.09),(1.43,0)]])])
    strips = [(0, tau, 32, [(.72*r,1.61*r,.11,-.08,-.38,"043956",a) for r,a in
                            [(0,.54),(.49,.36),(.72,.18),(1,0)]])]
    for a in [-2.85,-1.15]:
        for radius, alpha, width in [(.59,.48,.025),(.71,.25,.015)]:
            strips.append((a, a+.86, 14, [(r,r*1.46,0,-.59,.37,"c1fff9",alpha)
                                          for r in [radius, radius+width]]))
    layer("Wake", strips)


def rig(model, t, bed, veil, dust):
    s = t.scene
    s.frame_set(1)
    prefix = "Wide" if t.wide else "Tall"
    root = model.node(prefix, rotation=[-(2**-.5), 0, 0, 2**-.5])
    model.add("scenes", dict(name=t.layout.title(), nodes=[root]))
    perspective = dict(aspectRatio=t.w/t.h, yfov=2*atan(.5*t.h/t.f), znear=1, zfar=80)
    camera = model.add("cameras", dict(name=prefix+"Camera", type="perspective", perspective=perspective))
    model.node(prefix+"Camera", root, s.camera.matrix_world, camera=camera)
    terrain(model, t, prefix, root, bed)
    surface(model, t, root, prefix, veil)
    for name, x, y, scale, angle in ([("Koi", 766, 110, .92, -.86), ("Gold", 117, 96, .46, -1.4)] if t.wide
                                    else [("Koi", 353, 366, .60, -.38), ("Gold", 22, 312, .34, 3.05)]):
        node = model.node(prefix+name, root, translation=list(t.point(x,y,-1)), scale=[scale]*3,
                          rotation=[0,0,sin(angle/2),cos(angle/2)])
        for role, part in (("Body", name), ("Wake", "Wake")):
            model.node(prefix+name+role, node, mesh=model.assets[part])

    flower = one(s, "Lotus")
    base = model.node(prefix+"Lotus", root, flower.matrix_world)
    model.node(prefix+"Heart", base, mesh=model.assets["Heart"])
    bloom = model.node(prefix+"Bloom", base, mesh=model.assets["Bloom"])
    pearl = one(s, "The wishing pearl")
    ball = model.node(prefix+"Pearl", base, pearl.matrix_local, mesh=model.assets["Pearl"])
    model.node(prefix+"Halo", ball, mesh=model.assets["Halo"])
    stars = find(s, "Sun dust")
    if "Spark" not in model.assets:
        star = stars[0]
        xy = triangles(star, Matrix.Identity(4), lambda p: (*p, *color("ffea87")[:3]))
        model.batch("Spark", dust, [xy], uv=False)
    moving = [(pearl, ball)]
    for i, star in enumerate(stars):
        node = model.node(prefix+f"Spark{i}", base, star.matrix_local, mesh=model.assets["Spark"])
        moving.append((star, node))
    clip = model.add("animations", dict(name=prefix+"Win", channels=[], samplers=[]))
    frames = list(range(1, 41))
    times = lambda fs: (np.array(fs)-1)*1.7/39
    model.track(clip, bloom, "weights", times(BLOOM), np.eye(len(BLOOM))[:, 1:])
    tracks = [[] for _ in moving]
    for frame in frames:
        s.frame_set(frame)
        for (actor, _), values in zip(moving, tracks):
            p, q, k = actor.matrix_local.decompose()
            values.append((tuple(p), (q.x,q.y,q.z,q.w), tuple(k)))
    for (_, node), poses in zip(moving, tracks):
        for prop, values in zip(("translation","rotation","scale"), zip(*poses)):
            model.track(clip, node, prop, times(frames), values)
    print(prefix, model.triangles, "triangles so far", flush=True)


def main():
    model = Model()
    model.doc["asset"]["generator"] = "Word Poker / Lily Pad Lounge"
    bed, paint, alpha, dust = paints(model)
    veil = model.material("Reflected sky", alpha=True)
    model.doc["materials"][veil]["pbrMetallicRoughness"]["baseColorTexture"] = {"index": 0}
    scenes = views()
    s = scenes[1]
    bpy.context.window.scene = s
    s.frame_set(1)
    items = {name: tile(name, parts) for name, parts in cast(s)}
    for name in ["Koi", "Gold"]:
        fish(model, paint, name, items[name])
    for name in ["Heart", "Pearl"]:
        pts, idx, uv = items[name]
        model.mesh(name, paint, pts, idx, uv=uv)
    petals(model, s, paint, items)
    light(model, alpha)
    for scene in scenes:
        bpy.context.window.scene = scene
        rig(model, Table(scene), bed, veil, dust)
    model.save(TABLE.with_suffix(".glb"))


if __name__ == "__main__":
    main()
