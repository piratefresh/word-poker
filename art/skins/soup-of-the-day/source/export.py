"""Export the two fixed views with articulated ingredients and a separate layout clip."""
import sys
from pathlib import Path
from math import atan, atan2, sin, cos, pi, tau
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.geometry import convex_hull_2d

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from bake import actors, geometry, evaluated, stamp, STAMPS, INSETS
from tureen import Table, TABLE, WORK, color, one, find
from glb import Model

MODES = ["Play", "Raise", "Watch"]
# The deal through the river is a single held pose.
FRAMES = (1, *range(117, 220))
TIMES = (np.asarray(FRAMES) - 1) / 60


def read(name):
    image = bpy.data.images.load(str(WORK / (name + ".png")))
    w, h = image.size
    data = np.empty((h, w, 4), np.float32)
    image.pixels.foreach_get(data.ravel())
    return np.rint(np.clip(data[::-1] * 255, 0, 255)).astype(np.uint8)


def padding(sheet):
    # Extend the colour past the edge of the opaque mesh before JPEG compression.
    rgb = sheet[:, :, :3].copy()
    opaque = sheet[:, :, 3] > 95
    for _ in range(12):
        for step in (-1, 1):
            for axis in (0, 1):
                edge = ~opaque & np.roll(opaque, step, axis)
                if np.any(edge):
                    y, x = np.where(edge)
                    rgb[y, x] = rgb[y-step if axis == 0 else y, x-step if axis == 1 else x]
                    opaque[edge] = True
    return rgb


def grade(t, pixels):
    """Hold highlights back under the translucent seats, particularly a folded player."""
    h, w = pixels.shape[:2]
    y, x = np.ogrid[:h, :w]
    u, v = x*t.w/w, y*t.h/h

    # Keep the jug and pepper mill legible in the band above the far rim.
    if t.wide:
        far = np.exp(-((v-47)/77)**2 - ((u-422)/309)**4)
        near = np.exp(-((v-228)/82)**2 - ((u-766)/111)**2)
        tablecloth = np.exp(-((v-8)/22)**4 - ((u-422)/224)**4)
        factor = 1 - 0.27*far - 0.13*near + 0.41*tablecloth
    else:
        factor = 1 + 0.21*np.exp(-((v-106)/55)**2 - ((u-192)/112)**4)
    return np.uint8(np.round(np.clip(pixels*factor[:, :, None], 0, 255)))


def inset(t, box):
    x, y, w, h, left, top = box
    a = round(x*(2000 if t.wide else 924)/t.w)
    b = round(y*(924 if t.wide else 2000)/t.h)
    return a, b, round(2000*w/844), round(2000*h/844), left, top


def paints(model, views):
    room = np.zeros((2048, 2048, 3), np.uint8)
    cast = padding(read("ingredients"))
    for t in views:
        pic = grade(t, read(t.layout + "-room")[:, :, :3])
        if t.wide:
            pic = np.rot90(pic, -1)
        left = 1024 * int(t.wide)
        room[:, left:left+1024] = np.pad(pic, ((24, 24), (50, 50), (0, 0)), mode="edge")
        served = grade(t, read(t.layout + "-extra")[:, :, :3])
        for box in INSETS[t.layout]:
            x, y, w, h, u, v = inset(t, box)
            # Generous bleed protects the mobile mip levels.
            cast[v-12:v+h+12, u-12:u+w+12] = served[y-12:y+h+12, x-12:x+w+12]
    return (
        model.material("Supper • kitchen light", room),
        model.material("Alphabet soup • ingredients", cast),
        model.material("Rescue • spray and gold"),
        model.material("Contact • broth", alpha=True),
    )


def triangles(ob, transform, vertex):
    item = evaluated(ob)
    m = item.to_mesh()
    coords = np.array([vertex(transform @ p.co) for p in m.vertices], dtype="f")
    faces = np.asarray([tuple(tri.vertices) for tri in m.loop_triangles])
    item.to_mesh_clear()
    return coords[faces.ravel()]


def outlines(t):
    """Keep the baked prop silhouettes for checking the game captures after export."""
    items = {}
    for root in t.scene.objects:
        if not root.get("Kitchen"):
            continue
        pts = []
        for ob, xf in geometry(root):
            obj = evaluated(ob)
            m = obj.to_mesh()
            matrix = root.matrix_world @ xf
            pts.extend(Vector(t.screen(matrix @ v.co)) for v in m.vertices)
            obj.to_mesh_clear()
        hull = [[round(n, 3) for n in pts[i]] for i in convex_hull_2d(pts)]
        items[root.name] = dict(hull=hull, extra=bool(root.get("Extra")))
    return items


def grid(rows, cols, point):
    data = []
    for r in range(rows):
        for c in range(cols):
            for a, b in [(0,0), (0,1), (1,1), (1,1), (1,0), (0,0)]:
                data.append(point((c+a)/cols, (r+b)/rows))
    return np.array(data)


def terrain(model, t, root, prefix, layout, bed, cast):
    def vertex(p):
        x, y = t.screen(p)
        u, v = x / t.w, y / t.h
        if t.wide:
            u, v = 1-v, u
        return *p, (int(t.wide)*1024+50+924*u)/2048, (24+2000*v)/2048

    def background(u, v):
        ray = Vector(((u-0.5)*(t.w+2), (0.5-v)*(t.h+2), -t.f))
        return vertex(t.eye + t.rot @ ray * (49/t.f))

    room = [grid(1, 1, background)]
    for name in ("Glazed earthenware", "Meniscus", "Handle"):
        for ob in find(t.scene, name):
            room.append(triangles(ob, ob.matrix_world, vertex))
    # Rigid geometry at the waterline occludes the egg when it ducks.
    pool = one(t.scene, "Satin pool")
    centre = pool.matrix_world.translation
    contour = [pool.matrix_world @ v.co for v in pool.data.vertices]
    contour.sort(key=lambda p: atan2(p.y-centre.y, p.x-centre.x))
    before = [vertex(centre)] * len(contour)
    fill = []
    for i in range(1, 13):
        ring = [vertex(centre.lerp(p, i/12)) for p in contour]
        for j in range(len(contour)):
            fill.extend([before[j-1], ring[j-1], ring[j], ring[j], before[j], before[j-1]])
        before = ring
    room.append(np.asarray(fill))
    terrain_id = model.batch(prefix + "Tureen", bed, room)
    model.node(prefix + "Tureen", root, mesh=terrain_id, extras={"kitchen": outlines(t)})
    # This shallow surface and its baked ingredients disappear for Raise or Watch.
    layer = []
    for rect in INSETS[t.layout]:
        x, y, w, h, u, v = inset(t, rect)
        def patch(a, b):
            px = (x + w*a)*t.w/(2000 if t.wide else 924)
            py = (y + h*b)*t.h/(924 if t.wide else 2000)
            return *t.point(px, py, 0.016), (u+w*a)/2048, (v+h*b)/2048
        layer.append(grid(10, 6, patch))
    part = model.batch(prefix + "Garnish", cast, layer)
    node = model.node(prefix + "Garnish", root, mesh=part)
    model.track(layout, node, "scale", [0., 1., 2.], [(1,)*3, (0,)*3, (0,)*3])


def make_cast(model, views, paint):
    for t in views:
        bpy.context.window.scene = t.scene
        t.scene.frame_set(219)
        for part, root in actors(t.scene).items():
            if t.wide and part != "Spoon":
                continue
            name = "WideSpoon" if t.wide else part
            if name not in STAMPS:
                continue
            basis = stamp(name, root)
            def vertex(p):
                x, y, _ = basis @ p
                return *p, 0.5+x/8, 0.5-y/8
            model.batch(name, paint, [triangles(ob, xf, vertex) for ob, xf in geometry(root)])


def effects(model, s, paint):
    """One vertex-colour batch for the jets and glints. Each shape is an independent axis."""
    pts, rgb, corners = [], [], []
    shapes = {k: [] for k in ("Width", "Height", "Rays", "QuarterTurn", "Spread", "Gravity")}
    cast = actors(s)
    for name in ("Splash", "Drops", "Lights"):
        for ob, xf in geometry(cast[name]):
            m = ob.data
            indices = {}
            for tri in m.loop_triangles:
                tint = m.materials[tri.material_index].diffuse_color[:3]
                for i in tri.vertices:
                    # Share the morph coordinates at smooth corners. Split the star at its gold facets.
                    key = (i, tri.material_index if name == "Lights" else 0)
                    corners.append(indices.get(key, len(pts)))
                    if key in indices:
                        continue
                    indices[key] = len(pts)
                    v = m.vertices[i]
                    p = xf @ v.co
                    x, y, z = p
                    pts.append(tuple(p))
                    if name != "Lights":
                        strength = max(0., v.normal.dot(Vector((-0.55, -0.57, 0.61))))
                        shade = Vector(color("589319")[:3]).lerp(Vector(color("e2e94f")[:3]), strength)
                        rgb.append(shade.lerp(Vector(color("fffbd3")[:3]), strength**8))
                        for actor, a, b in [("Splash", "Width", "Height"), ("Drops", "Spread", "Gravity")]:
                            shapes[a].append((0, 0, z) if name == actor else p)
                            shapes[b].append((x, y, 0) if name == actor else p)
                        shapes["Rays"].append(p)
                        shapes["QuarterTurn"].append(p)
                    else:
                        rgb.append(tint)
                        shapes["Width"].append(p)
                        shapes["Height"].append(p)
                        shapes["Spread"].append(p)
                        shapes["Gravity"].append(p)
                        shapes["Rays"].append((0, 0, 0))
                        shapes["QuarterTurn"].append((-y, x, z))
    batch = model.mesh("Rescue", paint, pts, corners, rgb=rgb, shapes=shapes)
    model.doc["meshes"][batch]["weights"] = [1., 1., 1., 0., 1., 1.]


def footprint(model, paint, name, rx, ry):
    """Small, soft shadows and broken reflections at the water line."""
    pts, faces, rgb = [], [], []
    def strip(stops, angle, length, count):
        for j in range(count+1):
            a = angle + length*j/count
            for i, (r, shade, alpha) in enumerate(stops):
                k = len(pts)
                pts.append((rx*r*cos(a), ry*r*sin(a), 0.022 if len(stops)>2 else 0.027))
                rgb.append((*color(shade)[:3], alpha))
                if i and j:
                    n = k - len(stops)
                    faces.append((n-1, n, k))
                    if i > 1 or stops[0][0]:
                        faces.append((k, k-1, n-1))
    strip([(0, "273608", 0.66), (0.46, "283c07", 0.51), (0.67, "1d2b04", 0.38),
           (0.82, "243506", 0.19), (1.0, "324201", 0)], 0, tau, 32)
    for angle, arc, col in [(0.08, 0.79, "efee88"), (3.25, 1.32, "ffdf75"),
                             (4.78, 0.52, "fffbb0"), (2.15, 0.45, "dadb59")]:
        strip([(0.8, col, 0.06), (0.842, col, 0.69)], angle, arc, 10)
    model.mesh(name, paint, pts, faces, rgb=rgb)


def rig(model, t, bed, paint):
    s = t.scene
    s.frame_set(1)
    prefix = "Wide" if t.wide else "Tall"
    root = model.node(prefix, rotation=[-(2**-0.5), 0, 0, 2**-0.5])
    model.add("scenes", dict(name=t.layout.title(), nodes=[root]))
    perspective = dict(aspectRatio=t.w/t.h, yfov=2*atan(0.5*t.h/t.f), znear=1, zfar=80)
    camera = model.add("cameras", dict(name=prefix+"Camera", type="perspective", perspective=perspective))
    model.node(prefix+"Camera", root, s.camera.matrix_world, camera=camera)
    clip = model.add("animations", dict(name=prefix+"Hand", channels=[], samplers=[]))
    layout = model.add("animations", dict(name=prefix+"Layout", channels=[], samplers=[]))
    terrain(model, t, root, prefix, layout, bed, paint)

    cast = actors(s)
    nodes, animated, shadows = {}, [], {}
    def joint(ob):
        if ob in nodes:
            return nodes[ob]
        if "Play" in ob:
            label = "Rescue" if ob == cast["Egg"].parent else ob.name.split(" ")[0]
            node = model.node(prefix+label+"Origin", root, ob.matrix_local)
            positions = [list(ob[mode]) for mode in MODES]
            model.track(layout, node, "translation", [0.,1.,2.], [p[:3] for p in positions])
            model.track(layout, node, "scale", [0.,1.,2.], [(p[3],)*3 for p in positions])
            if ob.get("RaiseTurn"):
                a = ob["RaiseTurn"]/2
                model.track(layout, node, "rotation", [0.,1.,2.],
                            [(0,0,0,1), (0,0,sin(a),cos(a)), (0,0,0,1)])
        else:
            parent = joint(ob.parent)
            part = ob.get("Actor")
            if part:
                asset = {"LastS": "FirstS", "SpoonO": "O", "Spoon": "WideSpoon" if t.wide else "Spoon"}.get(part, part)
                node = model.node(prefix+part, parent, ob.matrix_local, mesh=model.assets[asset])
                if ob.animation_data:
                    animated.append((node, ob, []))
                if part in ("Egg", "Raft", "FirstS", "LastS", "O"):
                    shape = {"Egg":"Oval", "Raft":"Wake"}.get(part, "Pasta")
                    shadows[part] = model.node(prefix+part+"Shadow", parent, mesh=model.assets[shape])
            else:
                node = model.node(prefix+ob.name.split(".")[0], parent, ob.matrix_local)
        nodes[ob] = node
        return node

    for name, item in cast.items():
        if name not in ("Splash", "Drops", "Lights"):
            joint(item)
    water = model.node(prefix+"Splash", joint(cast["Egg"].parent), mesh=model.assets["Rescue"])
    weights = []
    sizes = {part: [] for part in shadows}
    for frame in FRAMES:
        s.frame_set(frame)
        for _, ob, data in animated:
            a, b, c = ob.matrix_local.decompose()
            data.append((tuple(a), (b.x,b.y,b.z,b.w), tuple(c)))
        spray, lights, drops = cast["Splash"], cast["Lights"], cast["Drops"]
        phase = lights.rotation_euler.z
        k = lights.scale.x
        weights.append((1-spray.scale.x, 1-spray.scale.z, 1-k*(cos(phase)+sin(phase)), k*sin(phase),
                        1-drops.scale.x, 1-drops.scale.z))
        for part in shadows:
            z = cast[part].location.z
            if part == "Egg":
                r = 0.83 + 0.34*min(1, max(0, (frame-166)/11)) + 0.19*max(0, 1-abs(frame-181)/9)
            elif part == "Raft":
                r = 1 - (z-0.061)*0.43
            else:
                r = 1 - (z-0.083)*0.54 + 0.2*max(0, 1-abs(frame-152)/9)
            sizes[part].append((r, r, 1.))
    model.track(clip, water, "weights", TIMES, weights)
    for part, node in shadows.items():
        size = sizes[part]
        model.doc["nodes"][node]["scale"] = list(size[0])
        model.track(clip, node, "scale", TIMES, size)
    for node, _, data in animated:
        for path, values in zip(("translation","rotation","scale"), zip(*data)):
            model.track(clip, node, path, TIMES, values)
    # These are three distinct HUDs. An interpolated pose could cover a control.
    for sampler in model.doc["animations"][layout]["samplers"]:
        sampler["interpolation"] = "STEP"
    print(prefix, model.triangles, "triangles so far", flush=True)


def main():
    assert Path(bpy.data.filepath) == TABLE
    model = Model()
    model.doc["asset"]["generator"] = "Word Poker / Soup of the day"
    views = []
    for s in sorted(bpy.data.scenes, key=lambda s: s.render.resolution_x):
        bpy.context.window.scene = s
        s.frame_set(1)
        views.append(Table(s))
    bed, paint, splash, alpha = paints(model, views)
    make_cast(model, views, paint)
    bpy.context.window.scene = views[0].scene
    effects(model, views[0].scene, splash)
    footprint(model, alpha, "Pasta", 0.56, 0.573)
    footprint(model, alpha, "Oval", 1.079, 1.069)
    footprint(model, alpha, "Wake", 1.18, 1.0)
    for t in views:
        bpy.context.window.scene = t.scene
        rig(model, t, bed, paint)
    model.save(TABLE.with_suffix(".glb"))


if __name__ == "__main__":
    main()
