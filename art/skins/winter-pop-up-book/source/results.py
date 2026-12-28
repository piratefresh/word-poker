"""Give Results its own open spread. The player cards keep their captured geometry."""

from pathlib import Path
import json
import math
import random
import sys
import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build import WORK, HERE, BOOK, bake_settings, one, numbered, material, color, clone


def dyed(name, base, top, grain=0.27):
    m = material(name, base)
    tree = m.node_tree
    nodes = tree.nodes
    link = tree.links.new
    coord = nodes.new("ShaderNodeTexCoord")
    split = nodes.new("ShaderNodeSeparateXYZ")
    noise = nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 184.0
    noise.inputs["Detail"].default_value = 2.5
    mix = nodes.new("ShaderNodeMixRGB")
    mix.blend_type = "MULTIPLY"
    mix.inputs[0].default_value = grain
    roll = nodes.new("ShaderNodeValToRGB")
    roll.color_ramp.elements[0].color = color(base)
    roll.color_ramp.elements[1].color = color(top)
    link(coord.outputs["Generated"], noise.inputs["Vector"])
    link(coord.outputs["Generated"], split.inputs[0])
    link(split.outputs["Y"], roll.inputs[0])
    link(roll.outputs[0], mix.inputs[1])
    link(noise.outputs["Fac"], mix.inputs[2])
    link(mix.outputs[0], nodes["Principled BSDF"].inputs["Base Color"])
    return m


class Spread:
    def __init__(self, s):
        self.s = s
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
            if c.name.startswith(("01", "02", "06")):
                for o in list(c.objects):
                    bpy.data.objects.remove(o, do_unlink=True)
                bpy.data.collections.remove(c)
        s.camera.data.type = "ORTHO"
        s.camera.data.ortho_scale = self.h / 50
        s.camera.data.sensor_fit = "VERTICAL"
        s.camera.location = self.p(self.w * 0.5, self.h * 0.5, 1500)
        s.camera.rotation_euler = (0, 0, 0)
        s.render.resolution_y = self.h * 2
        self.stock = bpy.data.collections.new("01   Night book")
        self.scene = bpy.data.collections.new("02   Cutaway hills")
        s.collection.children.link(self.stock)
        s.collection.children.link(self.scene)
        self.gold = material("Gilded edges", "ffc262", 0.38, 0.35)
        self.ink = material("Printed gold", "cb8c47", 0.18, 0.13)
        self.frost = material("Moonlit snow", "bfdcf7", 0, 0.05)
        self.warm = material("Fresh cut", "fff2d4", 0, 0.07)
        self.rng = random.Random(1338)
        s.frame_start = 117
        s.frame_end = 219
        s.frame_set(219)
        for o in list(s.objects):
            if o.type == "LIGHT" and not o.parent:
                bpy.data.objects.remove(o, do_unlink=True)
        for name, x, y, z, power, size, tint in [
            ("Winter sun", 0.05, 0.11, 642, 2180, 4.7, (1, 0.82, 0.66)),
            ("Starlight", 0.93, 0.85, 426, 740, 5.1, (0.61, 0.78, 1)),
            ("Sky bounce", 0.9, 0.27, 436, 695, 5, (1, 0.81, 0.61)),
            ("Paper edge", 0.7, -0.31, 300, 818, 3, (0.55, 0.75, 1)),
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

    def card(self, name, pts, z, mat, d=0, b=0.0, prop=False):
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
        (self.scene if prop else self.stock).objects.link(ob)
        if b:
            mod = ob.modifiers.new("Rolled edges", "BEVEL")
            mod.width = b / 50
            mod.segments = 3
            ob.modifiers.new("Weighted normals", "WEIGHTED_NORMAL")
        return ob

    def rect(self, name, x, y, w, h, r, z, mat, d=0, b=0):
        if r:
            pts = []
            for i, (cx, cy) in enumerate(
                [(x + w - r, y + r), (x + w - r, y + h - r), (x + r, y + h - r), (x + r, y + r)]
            ):
                for j in range(8):
                    a = math.pi * 0.5 * (i - 1 + j / 7)
                    pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
        else:
            pts = [(x, y), (x + w, y), (x + w, y + h), (x, y + h)]
        return self.card(name, pts, z, mat, d, b)

    def spark(self, x, y, r, z, mat, prop=False):
        self.card(
            "Stamped star",
            [
                (x + dx * r, y + dy * r)
                for dx, dy in [
                    (0, -1.22),
                    (0.2, -0.24),
                    (1, 0),
                    (0.2, 0.22),
                    (0, 1.18),
                    (-0.2, 0.2),
                    (-1, 0),
                    (-0.2, -0.24),
                ]
            ],
            z,
            mat,
            0.26,
            prop=prop,
        )

    def drift(self, x, y, w, h, z, shade):
        pts = [
            (
                x + w * k / 25,
                y - h * math.sin(math.pi * k / 25) ** 0.72 * (0.92 + 0.09 * math.cos(k * 0.43)),
            )
            for k in range(26)
        ]
        pts.extend([(x + w - 2, y + 3), (x + 2, y + 3)])
        self.card("Leaf · snowdrift", pts, z, shade, 2, 0.42, True)

    def place(self, o, x, y, size, yaw=0, tilt=0.28, z=10):
        o.animation_data_clear()
        o.location = self.p(x, y, z)
        o.rotation_euler = (tilt, 0, yaw)
        o.scale = (size,) * 3
        return o

    def lay_book(self):
        w, e = self.w, self.edge
        red = dyed("Cranberry buckram " + self.name, "8f132d", "c92940", 0.32)
        velvet = dyed("Winter blue " + self.name, "071b2e", "1c3547", 0.54)
        green = dyed("Juniper " + self.name, "0e3438", "164e43", 0.56)
        sky = dyed("Solstice " + self.name, "495280", "1b3255", 0.38)
        self.rect("Night cloth", -40, -40, w + 80, self.h + 100, 0, -16, velvet)
        self.rect("Red binding", 4, 31, w - 8, e - 32, 16, -9, red, 7, 2)
        self.rect("Gilt leaves", 8, 32, w - 16, e - 35, 14, -5, self.gold, 4, 1.2)
        self.rect("Edge of leaves", 9, 33, w - 18, e - 38, 13, -3, self.warm, 2, 0.65)
        self.rect("Opening leaf", 10, 32, w - 20, e - 40, 11, 0, green, 3, 0.79)
        self.rect("Pressed rule", 16, 40, w - 32, e - 54, 7, 0.25, self.gold)
        self.rect("Inner page", 17.25, 40, w - 34.5, e - 55.25, 6, 0.44, green)
        crest = 166 if self.wide else 221
        self.rect("Dusk", 11, 40, w - 22, crest - 40, 0, 1, sky)
        for i, (tint, delta) in enumerate([("37467a", 0), ("496698", 11), ("235061", 18), ("0c413e", 23)]):
            pts = []
            for k in range(129):
                a = k / 128
                height = (
                    crest
                    - 27
                    + delta
                    + (14 - i * 2) * math.sin(a * 13 + 1.95 * i)
                    + 5 * math.cos(a * 21 + i * 0.9)
                )
                pts.append((12 + a * (w - 24), height))
            pts.extend([(w - 12, crest + 18 + i * 1.5), (12, crest + 18 + i * 1.5)])
            self.card(
                "Cut mountains",
                pts,
                2 + i * 0.94,
                green if i == 3 else material("Cloud " + str(i), tint),
                0.85,
            )
        self.rect("Fold", 12, crest + 22, w - 24, 1.25, 0, 6.1, material("Crease", "1c5153"))
        if self.wide:
            for u in [13, w * 0.5 + 120]:
                self.rect("Gold hairline", u, crest + 24, w * 0.5 - 133, 0.68, 0, 6.1, self.ink)
        else:
            self.rect("Gold hairline", 13, crest + 24, w - 26, 0.68, 0, 6.1, self.ink)
        for i in range(48 if self.wide else 28):
            x = self.rng.uniform(20, w - 20)
            y = self.rng.uniform(49, crest - 22)
            if abs(x - w / 2) < (128 if self.wide else 94) and y > 96:
                continue
            self.spark(x, y, self.rng.uniform(1, 3.6), 1.6, material("Sky flecks", "849fc1", 0, 0.19))
        self.rect("Top binding", -3, -7, w + 6, 53, 0, 11, velvet, 3, 0.75)
        self.rect("Red band", -2, 42, w + 4, 3, 0, 11.5, red)
        self.rect("Header foil", 0, 44.6, w, 0.95, 0, 12, self.gold)
        for x in (w * 0.5 - 88, w * 0.5 + 88):
            self.spark(x, 22, 4.7, 13, self.gold)
        red.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = color("bb1736")
        red.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 0.32
        self.card(
            "Page marker",
            [(w - 61, -6), (w - 32, -6), (w - 32, 38), (w - 46.5, 31), (w - 61, 38)],
            14,
            red,
            2,
            0.6,
        )
        self.spark(w - 46.5, 17, 7, 14.5, self.gold)
        # Keep a clean edge beneath the local scorecard, level with the live footer.
        for side in (-1, 1):
            for k in range(4):
                x = w / 2 + side * (w / 2 - 26 - k * 9)
                self.spark(x, e - 24, 4 - k * 0.64, 1.2, self.gold)
            for k in range(6):
                self.spark(w / 2 + side * (w / 2 - 23), crest + 50 + k * 26, 1.45, 0.81, self.ink)

    def stage(self):
        s = self.s
        if self.wide:
            tree = (155, 162, 0.486, -0.044, 0.33, 15)
            house = (684, 165, 0.892, 0.062, 0.28, 17)
            cottage = (603, 154, 0.53, -0.072, 0.21, 12)
            mail = (635, 381, 0.97, 0.103, 0.23, 14)
            snowman = (210, 386, 0.93, -0.057, 0.21, 15)
            forest = [
                (74, 159, 0.94),
                (239, 158, 0.688),
                (765, 165, 0.92),
                (97, 385, 0.78),
                (760, 386, 0.973),
            ]
            ridges = [(22, 162, 259, 22), (560, 168, 254, 23), (21, 386, 252, 34), (584, 386, 233, 29)]
            stars = [
                (111, 89, 4),
                (202, 102, 6),
                (273, 133, 3),
                (571, 87, 4),
                (743, 77, 5),
                (792, 115, 3),
                (51, 326, 5),
                (151, 342, 3),
                (267, 351, 6),
                (582, 349, 3),
                (711, 322, 5),
                (795, 335, 3),
            ]
        else:
            tree = (52, 211, 0.72, -0.061, 0.28, 14)
            house = (339, 214, 0.675, 0.039, 0.19, 18)
            cottage = (320, 155, 0.385, -0.09, 0.24, 10)
            mail = (329, 656, 0.905, 0.151, 0.19, 14)
            snowman = (53, 658, 0.86, -0.077, 0.24, 14)
            forest = [
                (29, 211, 0.58),
                (29, 609, 0.66),
                (357, 140, 0.638),
                (361, 660, 0.56),
                (355, 594, 0.713),
            ]
            # Reserve the outer edge of either winner's six-percent pulse.
            ridges = [(9, 217, 85, 15), (297, 218, 84, 16), (9, 660, 82, 22), (298, 662, 82, 19)]
            stars = [
                (23, 91, 3),
                (86, 128, 4),
                (23, 477, 4),
                (63, 528, 3),
                (82, 581, 4),
                (321, 435, 4),
                (352, 471, 5),
                (305, 550, 4),
                (82, 455, 2),
            ]
        for x, y, w, h in ridges:
            self.drift(x, y - 4, w, h, 8, self.frost)
            self.drift(x + 1, y, w - 2, h * 0.56, 12, self.warm)
        for x, y, r in stars:
            self.spark(x, y, r, 10, self.gold, True)
        for o, p in zip(numbered(s, "Evergreen"), forest):
            self.place(o, *p, 0.023, 0.33, 10)
        if not self.wide:
            self.drift(11, 609, 55, 12, 9, self.frost)
            self.drift(326, 596, 51, 10, 9, self.frost)
        # Slender strings sag under the little foil stars. Each string is cut
        # short of the central winner card, even in the longer opposing outcome.
        span = 264 if self.wide else 79
        for end in (-1, 1):
            pts = []
            for i in range(49):
                x = 14 + i * span / 48
                y = 49 + (19 if self.wide else 10) * math.sin(math.pi * i / 48)
                pts.append((x if end < 0 else self.w - x, y))
            self.card(
                "Thread", pts + [(x, y + 0.98) for x, y in reversed(pts)], 3, self.ink, 0.38, prop=True
            )
            for i in [6, 13, 20, 28, 35, 42] if self.wide else [8, 23, 39]:
                x, y = pts[i]
                self.spark(x, y + 3, 3.1 if i % 2 else 4.2, 4, self.gold, True)
        self.place(one(s, "The big spruce"), *tree)
        self.place(one(s, "Cottage"), *house)
        self.place(one(s, "Cottage · neighbour"), *cottage)
        self.place(one(s, "Letters"), *mail)
        self.place(one(s, "Snowman"), *snowman)
        for o in one(s, "Star hinge").children:
            if o.type != "MESH":
                continue
            for slot in o.material_slots:
                # Make the foil carry the same glint as the illuminated gameplay tree.
                slot.material = slot.material.copy()
                slot.material.node_tree.animation_data_clear()
                shader = slot.material.node_tree.nodes["Principled BSDF"]
                shader.inputs["Emission Color"].default_value = slot.material.diffuse_color
                shader.inputs["Emission Strength"].default_value = 3.15
        for i, o in enumerate(numbered(s, "Glow")):
            o.data.animation_data_clear()
            for f, intensity in [(117, 0), (154, 8), (219, 6)]:
                o.data.energy = intensity
                o.data.keyframe_insert("energy", frame=f)
        if self.wide:
            # A small companion tree at the outer corners of the low snowfields.
            for x, y, k in [(56, 384, 0.52), (138, 379, 0.553), (714, 385, 0.604), (787, 386, 0.532)]:
                self.place(clone(numbered(s, "Evergreen")[1], self.scene), x, y, k, -0.067, 0.37, 14)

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
    assert Path(bpy.data.filepath) == BOOK
    pct, samples = map(int, sys.argv[sys.argv.index("--") + 1 :]) if "--" in sys.argv else (100, 80)
    bpy.context.preferences.filepaths.save_version = 0
    for s in list(bpy.data.scenes):
        bpy.context.window.scene = s
        view = Spread(s)
        view.lay_book()
        view.stage()
        s.name = view.name.title() + "  |  Winter Results"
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
            filepath=str(HERE / "winter-results.blend"), compress=True, relative_remap=False
        )


if __name__ == "__main__":
    main()
