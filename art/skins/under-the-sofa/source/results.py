"""A fresh camera for the two outcomes, registered to the captured scorecards."""
import json
from pathlib import Path
from math import cos, sin, pi, tau
import sys
import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build import HERE, TABLE, WORK, bake_settings, find, key, label, material, one, parts, remove_tree


def rounded(x, y, w, h, r, steps=8):
    r = min(r, w/2, h/2)
    corners = ((x+w-r, y+h-r), (x+r, y+h-r), (x+r, y+r), (x+w-r, y+r))
    return [(cx + r*cos(a), cy + r*sin(a)) for i, (cx, cy) in enumerate(corners)
            for a in [(i + k/steps)*pi/2 for k in range(steps+1)]]


class Workshop:
    """Model the small decorative parts in phone points, with editable bevels."""
    def p(self, x, y, z):
        return Vector(((x - self.w/2)/50, (self.edge/2 - y)/50, z/50))

    def screen(self, p):
        return self.w/2 + p.x*50, self.edge/2 - p.y*50

    def card(self, name, pts, z, mat, d=0, b=0):
        if sum(x*v - y*u for (x, y), (u, v) in zip(pts, pts[1:] + pts[:1])) > 0:
            pts = pts[::-1]
        data = bpy.data.meshes.new(name)
        n = len(pts)
        vs = [self.p(x, y, z) for x, y in pts]
        faces = [tuple(range(n))]
        if d:
            vs.extend(self.p(x, y, z-d) for x, y in pts)
            faces.extend((i, i+n, (i+1)%n + n, (i+1)%n) for i in range(n))
            faces.append(tuple(reversed(range(n, 2*n))))
        data.from_pydata(vs, [], faces)
        data.materials.append(mat)
        ob = bpy.data.objects.new(name, data)
        self.stock.objects.link(ob)
        if b:
            mod = ob.modifiers.new("Rolled edges", "BEVEL")
            mod.width, mod.segments = b/50, 4
            ob.modifiers.new("Weighted normals", "WEIGHTED_NORMAL")
        return ob

    def panel(self, name, x, y, w, h, radius, z, mat, bevel=0.3):
        return self.card(name, rounded(x, y, w, h, radius), z, mat, max(1.0, bevel*2.2), bevel)

    def disc(self, name, x, y, radius, z, mat, bevel=0.45):
        return self.card(name, [(x + radius*cos(i*tau/64), y + radius*sin(i*tau/64))
                                for i in range(64)], z, mat, max(1.0, bevel*2.2), bevel)

    def jewel(self, x, y, r, z, mat):
        pts = [(x+k*cos(a), y+k*sin(a)) for i in range(8)
               for a, k in [(pi*i/4, r if i % 2 == 0 else 0.4*r)]]
        return self.card("Four points", pts, z, mat, 0.8, 0.13)

    def cord(self, name, points, radius, z, mat, loop=False):
        path = bpy.data.curves.new(name, "CURVE")
        path.dimensions = "3D"
        path.bevel_depth, path.bevel_resolution = radius/50, 2
        spline = path.splines.new("POLY")
        spline.points.add(len(points) - 1)
        for p, (x, y) in zip(spline.points, points):
            p.co = (*self.p(x, y, z), 1)
        spline.use_cyclic_u = loop
        path.materials.append(mat)
        ob = bpy.data.objects.new(name, path)
        self.stock.objects.link(ob)
        return ob

    def seam(self, x, y, w, h, radius, z, mat, thickness=0.45, spacing=6):
        pts = rounded(x, y, w, h, radius, 12)
        loop = [Vector(p) for p in pts + pts[:1]]
        d = 0
        paths = []
        for a, b in zip(loop, loop[1:]):
            delta = b-a
            while d < delta.length:
                direction = delta.normalized()
                p = a+d*direction
                tangent = Vector((direction.y, -direction.x))
                paths.append([p + tangent*thickness, p - tangent*thickness,
                              p + direction*spacing*0.54 - tangent*thickness,
                              p + direction*spacing*0.54 + tangent*thickness])
                d += spacing
            d -= delta.length
        data = bpy.data.meshes.new("Topstitch")
        data.from_pydata([self.p(*p, z) for quad in paths for p in quad], [],
                         [(i+3, i+2, i+1, i) for i in range(0, len(paths)*4, 4)])
        data.materials.append(mat)
        ob = bpy.data.objects.new("Topstitch", data)
        self.stock.objects.link(ob)

    def light(self, name, pos, power, size, tint, target=(0, 0, 0), kind="AREA"):
        lamp = bpy.data.lights.new(name, kind)
        lamp.energy, lamp.color = power, tint
        if kind == "AREA":
            lamp.size = size
        else:
            lamp.shadow_soft_size = size
        ob = bpy.data.objects.new(name, lamp)
        self.stock.objects.link(ob)
        ob.location = pos
        ob.rotation_euler = (Vector(target) - ob.location).to_track_quat("-Z", "Y").to_euler()
        return ob


def geometry(name, outcome):
    path = WORK / ("results-" + outcome) / (name + "-geometry.json")
    if path.exists():
        return json.loads(path.read_text())
    html = (HERE / "index.html").read_text(encoding="utf-8")
    assets = html.split('id="assets">', 1)[1].split("</script>", 1)[0]
    return json.loads(assets)["results"][name + ("-results" if outcome == "win" else "-loss")]

class Spread(Workshop):
    def __init__(self, s):
        self.s = s
        self.w = s.render.resolution_x // 2
        self.wide = self.w > 600
        self.name = "landscape" if self.wide else "portrait"
        meta = geometry(self.name, "win")
        self.h = meta["header"] + meta["scroll"]
        self.edge = round(meta["board"]["y"] + meta["board"]["height"])
        self.stock = bpy.data.collections.new("06   Upholstery and card edging")
        s.collection.children.link(self.stock)
        # The fixed game vignette would fall across the wrong names on this screen.
        s.render.use_compositing = False
        s.camera.data.type = "ORTHO"
        s.camera.data.ortho_scale = self.h/50
        s.camera.data.sensor_fit = "VERTICAL"
        s.camera.location = self.p(self.w/2, self.h/2, 1400)
        s.camera.rotation_euler = (0, 0, 0)
        s.render.resolution_y = self.h*2
        for o in list(s.objects):
            if o.type == "LIGHT" and label(o) != "Rim":
                bpy.data.objects.remove(o, do_unlink=True)
        for o in find(s, "Rim"):
            if o.type == "LIGHT":
                o.data.energy = 2.4
        remove_tree(one(s, "Couch"))
        remove_tree(one(s, "Slipper"))
        self.gold = material("Pollen", "ffc776", 0.42, 0.36)
        self.plum = material("Port", "471944", 0, 0.18)
        self.rose = material("Thread", "fc997b", 0.14, 0.38)
        self.berry = material("Trim", "b3545c", 0.2, 0.19)
        for name, x, y, z, power, size, tint in [
            ("Apricot key", 0.15, 0.1, 525, 900, 5.8, (1, 0.67, 0.39)),
            ("Soft window", 0.97, 0.6, 445, 580, 4.8, (0.65, 0.59, 1)),
            ("Skirting", 0.48, 1.24, 370, 530, 3.7, (1, 0.45, 0.19)),
        ]:
            self.light(name, self.p(x*self.w, y*self.edge, z), power, size, tint)
        self.s.frame_set(117)

    def stage(self):
        w, c, h = self.w, self.w / 2, self.edge
        s = self.s
        board = one(s, "Card")
        surface = one(s, "Violet linen")
        board.location = self.p(c, (h+55)/2, 1.6)
        board.scale = ((w-29)/50/surface.dimensions.x*board.scale.x,
                       (h-52)/50/surface.dimensions.y*board.scale.y, 0.92)
        board.rotation_euler.z = 0
        timber = one(s, "Timber")
        timber.scale = (1.35, 1.35, 1)
        timber.location.y -= 2
        # A piped and stitched velvet strip stays pinned to the score header.
        self.panel("Sofa rail", -10, -16, w+20, 61, 8, 16, bpy.data.materials["Wine velvet"], 3)
        self.panel("Plush return", -8, 40, w+16, 6, 2, 18, self.plum, 1)
        self.panel("Golden piping", -8, 43, w+16, 1.4, 0.68, 19, self.gold, 0.35)
        self.panel("Pinned title", c-100, 6, 200, 34, 16, 19, self.plum, 2.5)
        self.cord("Satin", rounded(c-98, 7, 196, 31, 15), 0.85, 19.4, self.berry, True)
        for j in (-1, 1):
            self.jewel(c+84*j, 22.5, 4.3, 19.7, self.gold)
            for k in range(int((c-165)/7)):
                x = c + (109+7*k)*j
                self.cord("Rail stitch", [(x, 23), (x+3*j, 23)], 0.54, 19, self.rose)
        # The folds of the card change neither the app's pots nor the card rectangles.
        for f, outcome in [(117, "loss"), (219, "win")]:
            meta = geometry(self.name, outcome)
            plate = next(o["plate"] for o in meta["cards"] if "plate" in o)
            x, y, dx, dy = (plate[k] for k in ("x", "y", "width", "height"))
            marks = []
            marks.append(self.cord("Winner", rounded(x-4.7, y-4.7, dx+9.4, dy+9.4, 14),
                                   1.05, 4, self.gold, True))
            for j in (0, 1):
                q = x + (dx + 13 if j else -13)
                if self.wide and not j:
                    continue
                for offset, r in ((-14, 2.3), (0, 5.8), (14, 2.3)):
                    marks.append(self.jewel(q, y+dy/2+offset, r, 4.2, self.gold))
            for ob in marks:
                for at in (117, 219):
                    ob.hide_render = ob.hide_viewport = at != f
                    key(ob, at, "hide_render", "hide_viewport")
        self.props()
        bpy.context.view_layer.update()

    def props(self):
        def place(o, x, y, scale, angle=0, height=4, pitch=0):
            o.location = self.p(x, y, height)
            o.scale = (scale,)*3
            o.rotation_euler = (pitch, 0, angle)
            return o

        s = self.s
        actors = parts(s)
        bot = one(s, "Robot")
        bot.animation_data_clear()
        q = one(s, "Q tile and coins")
        coin = next(o for o in find(s, "Doubloon") if not o.parent)
        jade, coral = sorted(find(s, "Button"), key=lambda o: o.name)
        if self.wide:
            place(actors["Peach"], 163, 128, 0.86, 0.16)
            place(actors["Lilac"], 735, 137, 0.96, -0.17)
            place(q, 111, 346, 0.74, 0.15)
            place(coin, 153, 357, 0.31, 0.16, 16)
            place(jade, 234, 121, 0.72)
            place(coral, 208, 340, 0.67)
            place(actors["Marble"], 755, 337, 0.89, -0.2)
            place(actors["Crayon"], 660, 338, 0.66, 1.08, 12, -pi/2)
            place(bot, 626, 116, 0.79, -0.2, 3, -0.28)
        else:
            place(actors["Peach"], 55, 166, 0.72, 0.16)
            place(actors["Lilac"], 335, 180, 0.74, -0.19)
            place(q, 51, 593, 0.61, 0.21)
            place(coin, 75, 618, 0.216, 0.26, 20)
            place(jade, 54, 475, 0.68, 0.04)
            place(coral, 337, 473, 0.52)
            place(actors["Marble"], 339, 552, 0.68, -0.22)
            place(actors["Crayon"], 336, 626, 0.53, 0.48, 12, -pi/2)
            place(bot, 328, 99, 0.58, 0.19, 6, -0.19)
        parked = bot.location.copy()
        for f in (117, 219):
            bot.location = parked if f == 219 else self.p(self.w + 140, 60, 5)
            key(bot, f, "location")
        # A warm reflection under the parked cleaner distinguishes the two rooms.
        lamp = self.light("Sweeper", parked + Vector((0, -0.53, 0.4)), 8,
                          0.47, (1, 0.58, 0.16), kind="POINT")
        for f, energy in [(117, 0), (219, 8)]:
            lamp.data.energy = energy
            key(lamp.data, f, "energy")

    def silhouettes(self, filename):
        dg = bpy.context.evaluated_depsgraph_get()
        triangles = []
        for ob in self.s.objects:
            if ob.type not in ("MESH", "CURVE") or ob.name in self.stock.objects:
                continue
            if ob.users_collection[0].name.startswith(("01", "02")) and not ob.get("StaticProp"):
                continue
            obj = ob.evaluated_get(dg)
            m = obj.to_mesh()
            pts = [[round(x * 2, 2) for x in self.screen(obj.matrix_world @ p.co)] for p in m.vertices]
            triangles.extend([pts[i] for i in tri.vertices] for tri in m.loop_triangles)
            obj.to_mesh_clear()
        filename.write_text(json.dumps(triangles, separators=(",", ":")))


def main():
    assert Path(bpy.data.filepath) == TABLE
    pct, samples = map(int, sys.argv[sys.argv.index("--") + 1 :]) if "--" in sys.argv else (100, 80)
    bpy.context.preferences.filepaths.save_version = 0
    for s in list(bpy.data.scenes):
        bpy.context.window.scene = s
        view = Spread(s)
        view.stage()
        s.name = view.name.title() + "  |  Under the sofa · Results"
        s.timeline_markers.clear()
        s.timeline_markers.new("IN", frame=117)
        s.timeline_markers.new("WIND", frame=219)
        bake_settings(s, samples)
        s.render.resolution_percentage = pct
        s.render.use_persistent_data = True
        for frame, outcome in [(219, "win"), (117, "loss")]:
            s.frame_set(frame)
            folder = WORK / ("results-" + outcome)
            folder.mkdir(exist_ok=True, parents=True)
            if pct == 100:
                view.silhouettes(folder / (view.name + "-props.json"))
            s.render.filepath = str(folder / (view.name + ("-deck.png" if pct == 100 else "-draft.png")))
            bpy.ops.render.render(write_still=True)
        s.frame_set(219)
        s.render.filepath = "//results/" + view.name + "-"
    if pct == 100:
        bpy.context.window.scene = min(bpy.data.scenes, key=lambda s: s.render.resolution_x)
        bpy.ops.wm.save_as_mainfile(
            filepath=str(HERE / "sofa-results.blend"), compress=True, relative_remap=False
        )


if __name__ == "__main__":
    main()
