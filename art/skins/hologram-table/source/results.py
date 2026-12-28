"""Orthographic Results spread. Keep the app's viewport, header and all four card rectangles."""

from pathlib import Path
from math import cos, sin, pi, tau
import sys
import json
import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build import TABLE, WORK, HERE, bake_settings, material, color, one, key


def lamp(name, off, on, power=0.8, shine=0.18):
    m = material(name, on, shine, power)
    p = m.node_tree.nodes["Principled BSDF"]
    for at, rgb in [(117, off), (219, on)]:
        for field in ("Base Color", "Emission Color"):
            socket = p.inputs[field]
            socket.default_value = color(rgb)
            socket.keyframe_insert("default_value", frame=at)
    return m


def octagon(x, y, w, h, cut):
    r, b = x + w, y + h
    return [
        (x+cut, y), (r-cut, y), (r, y+cut), (r, b-cut),
        (r-cut, b), (x+cut, b), (x, b-cut), (x, y+cut),
    ]


class Spread:
    def __init__(self, s):
        self.s = s
        # The seat vignette is painted into gameplay, whose nameplates are in
        # different positions. Only use the optical bloom for the scoreboards.
        g = s.compositing_node_group
        g.links.new(g.nodes["Glare"].outputs["Image"], g.nodes["Group Output"].inputs["Image"])
        g.nodes["Glare"].inputs["Strength"].default_value = 0.42
        self.w = s.render.resolution_x // 2
        self.wide = self.w > 600
        self.name = "landscape" if self.wide else "portrait"
        layout = WORK / "results-win" / (self.name + "-geometry.json")
        if layout.exists():
            metrics = json.loads(layout.read_text())
        else:
            # The standalone preview includes the original measurements for both layouts.
            html = (HERE / "index.html").read_text(encoding="utf-8")
            archive = html.split('id="assets">', 1)[1].split("</script>", 1)[0]
            metrics = json.loads(archive)["results"][self.name + "-results"]
        self.h = metrics["header"] + metrics["scroll"]
        self.edge = round(metrics["board"]["y"] + metrics["board"]["height"])
        for c in list(s.collection.children):
            if c.name.startswith(("01", "02")):
                for o in list(c.objects):
                    bpy.data.objects.remove(o, do_unlink=True)
                bpy.data.collections.remove(c)
        s.camera.data.type = "ORTHO"
        s.camera.data.ortho_scale = self.h / 50
        s.camera.data.sensor_fit = "VERTICAL"
        s.camera.location = self.p(self.w * 0.5, self.h * 0.5, 1500)
        s.camera.rotation_euler = (0, 0, 0)
        s.render.resolution_y = self.h * 2
        self.stock = bpy.data.collections.new("01   Glass & copper")
        s.collection.children.link(self.stock)
        self.bronze = material("Cast brass", "ad512f", 0.59, 0.11)
        self.edgeLight = lamp("Rim lamp", "ed4025", "ffad33", 1.08)
        self.pin = lamp("Inner bead", "a1342c", "d9762b", 0.56, 0.40)
        self.gold = material("Copper edge", "e59a58", 0.53, 0.17)
        self.trim = material("Oxide", "6d2d28", 0.27, 0.15)
        self.black = material("Black enamel", "120a19", 0.12, 0.32)
        self.steel = material("Blue steel", "302037", 0.22, 0.18)
        self.teal = material("Pilot light", "77e6de", 0.20, 0.8)
        self.rule = material("Etched grid", "782332", 0.03, 0.14)
        s.frame_start = 117
        s.frame_end = 219
        s.frame_set(219)
        for o in list(s.objects):
            if o.type == "LIGHT" and not o.parent:
                bpy.data.objects.remove(o, do_unlink=True)
        for name, x, y, z, power, size, tint in [
            ("Amber key", 0.12, 0.07, 510, 820, 5.7, (1, 0.66, 0.39)),
            ("Blue bounce", 0.98, 0.66, 490, 552, 4.7, (0.71, 0.58, 1)),
            ("Rim softbox", 0.56, 1.13, 270, 420, 3.7, (1, 0.45, 0.18)),
        ]:
            data = bpy.data.lights.new(name, "AREA")
            data.energy, data.size, data.color = power, size, tint
            ob = bpy.data.objects.new(name, data)
            self.stock.objects.link(ob)
            ob.location = self.p(x * self.w, y * self.edge, z)
            ob.rotation_euler = (
                (self.p(self.w * 0.5, self.edge * 0.5, 0) - ob.location).to_track_quat("-Z", "Y").to_euler()
            )

    def p(self, x, y, z):
        return Vector(((x - self.w * 0.5) / 50, (self.edge * 0.5 - y) / 50, z / 50))

    def screen(self, p):
        return self.w * 0.5 + p.x * 50, self.edge * 0.5 - p.y * 50

    def card(self, name, pts, z, mat, d=0, b=0.0):
        if sum(x * v - y * u for (x, y), (u, v) in zip(pts, pts[1:] + pts[:1])) > 0:
            pts = pts[::-1]
        me = bpy.data.meshes.new(name)
        n = len(pts)
        vs = [self.p(x, y, z) for x, y in pts]
        faces = [tuple(range(n))]
        if d:
            vs.extend(self.p(x, y, z - d) for x, y in pts)
            faces.extend((i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n))
            faces.append(tuple(reversed(range(n, 2 * n))))
        me.from_pydata(vs, [], faces)
        me.materials.append(mat)
        ob = bpy.data.objects.new(name, me)
        self.stock.objects.link(ob)
        if b:
            mod = ob.modifiers.new("Rolled edges", "BEVEL")
            mod.width = b / 50
            mod.segments = 3
            ob.modifiers.new("Weighted normals", "WEIGHTED_NORMAL")
        return ob

    def panel(self, name, x, y, w, h, cut, z, mat, bevel=0.3):
        return self.card(name, octagon(x, y, w, h, cut), z, mat, max(1.0, bevel * 2.2), bevel)

    def line(self, a, b, width, depth, mat):
        x, y = a
        u, v = b
        vec = Vector((y-v, u-x)).normalized() * width * 0.5
        dx, dy = vec
        return self.card("Inlay", [(x-dx, y-dy), (u-dx, v-dy), (u+dx, v+dy), (x+dx, y+dy)], depth, mat)

    def jewel(self, x, y, r, z, mat):
        points = []
        for i in range(8):
            a, k = pi * i / 4, r if i % 2 == 0 else 0.47*r
            points.append((x + k*cos(a), y + k*sin(a)))
        self.card("Four points", points, z, mat, 0.8, 0.15)

    def contact(self, x, y, r, z):
        for d, mat in [(r, self.gold), (r * 0.66, self.black)]:
            self.card("Rivet", [(x+d*cos(i*tau/16), y+d*sin(i*tau/16)) for i in range(16)], z, mat, 0.6, 0.12)
            z += 0.28

    def stage(self):
        w, edge, c = self.w, self.edge, self.w / 2
        # Both screen sizes have their own mould, with the same 12 pt return.
        self.panel("Case", -12, -10, w+24, self.h+30, 2, -10, self.black)
        for k, (offset, mat) in enumerate([
            (1.0, self.trim), (2, self.black), (4, self.bronze), (5.4, self.steel),
            (8, self.edgeLight), (10.5, self.black), (13.2, self.pin),
            (14.5, bpy.data.materials["Burgundy glass"]),
        ]):
            self.panel("Chamfer", offset, 44 + offset, w-2*offset, edge-40-2*offset,
                       34-0.49*offset, k-7, mat, 0.75 if k != 7 else 0.28)
        # Etch the glass sparsely. No light passes through the scorecard text.
        cell = 55 if self.wide else 48
        origin = 98 if self.wide else 106
        for i in range(-int((c-15) / cell), int((c-15) / cell)+1):
            x = c + i*cell
            self.line((x, 59), (x, edge-11), 0.58, 0.2, self.rule)
        for y in range(origin, edge - 27, cell):
            self.line((15, y), (w-15, y), 0.58, 0.2, self.rule)
            for sign in [-1, 1]:
                x = 16 if sign < 0 else w - 16
                self.line((x, y), (x - sign * 4, y), 0.94, 0.32, self.pin)
        for side in (-1, 1):
            x = 0 if side == 1 else w
            def point(a, b):
                return x + side * a, b
            # A dark saddle, twin brass fasteners and small ice-blue registration light.
            for y in ([229] if self.wide else [250, 523]):
                for k, (r, paint) in enumerate([(0, self.bronze), (1.4, self.black)]):
                    self.panel("Rail clip", x + (2 if side == 1 else -16)+r, y-26+r, 14-2*r, 52-2*r,
                               4, 1+k, paint, 0.8)
                for n in range(-1, 2):
                    self.line(point(6, y+6*n), point(12, y+6*n), 2.8, 3.5, self.teal if not n else self.pin)
                for k in (-1, 1):
                    self.contact(*point(9, y + 19*k), 1.7, 3.6)
            # Bottom corner plates curve into the controls along the next seam.
            for k, paint in enumerate([self.bronze, self.black]):
                inset = k * 2
                p = [(5+inset, 43), (12, 50-inset), (53-inset, 9), (44, 0+inset)]
                self.card("Mitered clamp", [point(a, edge-b) for a,b in p], 1.5+k, paint, 1, 0.44)
            for n in range(3):
                self.line(point(22+5*n, edge-27+5*n), point(27+5*n, edge-32+5*n),
                          2.5, 4.2, self.teal if n == 1 else self.pin)
        # A quiet, pinned header with the same die-cut centre and pilot lamps.
        self.panel("Header", -4, -4, w+8, 50, 3, 12, self.black)
        self.line((0, 44.5), (w, 44.5), 1.3, 13, self.bronze)
        for n, mat in enumerate([self.trim, self.black]):
            self.panel("Title bezel", c-110+n, 4+n, 220-2*n, 38-2*n, 12, 14+n, mat, 0.5)
        for side in (-1, 1):
            self.jewel(c+side*87, 23, 5.4, 16, self.edgeLight)
            self.line((c + side*118, 23), (c + side*(c-67), 23), 1, 14, self.trim)
            for k in range(3):
                self.line((c + side*(115+5*k), 27), (c + side*(119+5*k), 19), 1.7, 15, self.pin)
        # Keep the two recognizable projections inside clear quadrants. Each
        # is still the actual animated assembly used in the gameplay model.
        for i, (name, axis) in enumerate([("Letter projector", "Prism axis"), ("Chip projector", "Stack axis")]):
            obj = one(self.s, name)
            x, y, size = (154, 132, 0.65) if self.wide else (54, 161, 0.625)
            if i:
                x = w - x
            obj.location = self.p(x, y, 11)
            obj.rotation_euler = (-0.27, 0, 0)
            obj.scale = (size,) * 3
            pivot = one(self.s, axis)
            pivot.rotation_mode = "XYZ"
            pivot.rotation_euler = (0.27 - (0.93 if i else 0.69), 0, 0)
            # Reduce the wet red core a little where the word is already bright.
            for o in obj.children:
                if o.type == "LIGHT":
                    o.data.energy = 5
        # The illuminated brackets track the winning plate. The folded seat
        # stays in its normal place. These surrounds belong to the scoreboard.
        for at, x, y, dx, dy in self.winners():
            for side in (-1, 1):
                cx = x - 6 if side < 0 else x + dx + 6
                for top in (-1, 1):
                    cy = y - 3 if top < 0 else y + dy + 3
                    for start, stop in [((0, 17), (0, 7)), ((0, 7), (7, 0)), ((7, 0), (18, 0))]:
                        a, b = (cx-side*start[0], cy-top*start[1]), (cx-side*stop[0], cy-top*stop[1])
                        mark = self.line(a, b, 1.8, 1.0, self.edgeLight)
                        for pose in (117, 219):
                            mark.hide_render = mark.hide_viewport = pose != at
                            key(mark, pose, "hide_render", "hide_viewport")
        bpy.context.view_layer.update()

    def winners(self):
        for at, name, phase in [(117, "loss", "loss"), (219, "win", "results")]:
            path = WORK / ("results-" + name) / (self.name + "-geometry.json")
            if path.exists():
                data = json.loads(path.read_text())
            else:
                html = (HERE / "index.html").read_text(encoding="utf-8")
                data = json.loads(html.split('id="assets">', 1)[1].split("</script>", 1)[0])["results"][self.name + "-" + phase]
            plate = next(c["plate"] for c in data["cards"] if "plate" in c)
            yield (at, *(plate[key] for key in ("x", "y", "width", "height")))

    def silhouettes(self, filename):
        dg = bpy.context.evaluated_depsgraph_get()
        triangles = []
        for ob in self.s.objects:
            if ob.type not in ("MESH", "CURVE") or ob.name in self.stock.objects:
                continue
            if ob.matrix_world.to_scale().length < 0.01:
                continue
            obj = ob.evaluated_get(dg)
            mesh = obj.to_mesh()
            pts = [[round(x * 2, 2) for x in self.screen(obj.matrix_world @ p.co)] for p in mesh.vertices]
            triangles.extend([pts[i] for i in tri.vertices] for tri in mesh.loop_triangles)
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
        s.name = view.name.title() + "  |  Hologram Results"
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
            filepath=str(HERE / "hologram-results.blend"), compress=True, relative_remap=False
        )


if __name__ == "__main__":
    main()
