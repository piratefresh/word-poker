"""Orthographic controls. The viewer keeps all text, hit areas and state live."""

from math import cos, sin, tau
from pathlib import Path
import sys
import bpy

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build import WORK, HERE, bake_settings, material, color
from results import Spread


def enamel(name, top, middle, bottom):
    m = material(name, top, 0.19, 0.48)
    tree = m.node_tree
    nodes, links = tree.nodes, tree.links
    p = nodes["Principled BSDF"]
    ramp = nodes.new("ShaderNodeValToRGB")
    coords = nodes.new("ShaderNodeTexCoord")
    separate = nodes.new("ShaderNodeSeparateXYZ")
    links.new(coords.outputs["Generated"], separate.inputs[0])
    links.new(separate.outputs["Y"], ramp.inputs[0])
    r = ramp.color_ramp
    r.elements[0].color = color(bottom)
    r.elements[1].color = color(top)
    r.elements.new(0.58).color = color(middle)
    for target in ("Base Color", "Emission Color"):
        links.new(ramp.outputs[0], p.inputs[target])
    p.inputs["Roughness"].default_value = 0.42
    return m


class Control:
    p = Spread.p
    card = Spread.card
    panel = Spread.panel
    contact = Spread.contact
    line = Spread.line
    jewel = Spread.jewel

    def __init__(self, name, w, h):
        s = bpy.data.scenes.new(name)
        bpy.context.window.scene = s
        self.s = s
        self.w, self.edge = w, h
        self.stock = s.collection
        s.render.engine = "CYCLES"
        s.render.resolution_x, s.render.resolution_y = w * 4, h * 4
        s.render.resolution_percentage = 100
        s.render.film_transparent = True
        s.render.image_settings.file_format = "PNG"
        s.render.image_settings.color_mode = "RGBA"
        s.view_settings.view_transform = "Khronos PBR Neutral"
        s.world = bpy.data.worlds.new("Reflected copper")
        s.world.color = (0.21, 0.145, 0.14)
        cam = bpy.data.cameras.new("Orthographic")
        cam.type, cam.ortho_scale, cam.sensor_fit = "ORTHO", h / 50, "VERTICAL"
        s.camera = bpy.data.objects.new("Lens", cam)
        self.stock.objects.link(s.camera)
        s.camera.location = (0, 0, 10)
        for index, (x, y, z, size, watts, hue) in enumerate([
            (-1.65, 2.8, 4.5, 4.6, 342, (1, 0.91, 0.8)),
            (3.5, -1.8, 3.3, 2.7, 161, (0.67, 0.72, 1)),
            (-4.2, -1.4, 1.2, 3, 84, (1, 0.48, 0.21)),
        ]):
            lamp = bpy.data.lights.new("Strip " + str(index), "AREA")
            lamp.energy, lamp.size, lamp.color = watts, size, hue
            ob = bpy.data.objects.new(lamp.name, lamp)
            self.stock.objects.link(ob)
            ob.location = (x, y, z)
            ob.rotation_euler = (-ob.location).to_track_quat("-Z", "Y").to_euler()
        self.copper = enamel("Brushed copper", "ffb157", "cc7033", "783329")
        self.black = material("Bakelite", "1c101e", 0.11, 0.18)
        self.steel = enamel("Anodised metal", "794738", "412330", "281224")
        self.trim = material("Trim", "c97848", 0.55, 0.27)
        self.gold = material("Polished fastener", "f29e4b", 0.45, 0.36)
        self.blue = material("Lamp", "63f8f6", 0.18, 1.25)
        self.red = material("Vermilion", "ff481d", 0.18, 0.91)
        self.sun = material("Amber", "ffce5b", 0.21, 1.12)
        self.field = enamel("Burgundy", "331324", "210e1d", "160d1c")

    def keycap(self, lit):
        w, h = self.w, self.edge
        face = enamel("Topaz", "ffdd7d", "ffb437", "ed781d") if lit else enamel("Garnet", "62303c", "401623", "2e0e20")
        rim = self.sun if lit else self.trim
        for n, (inset, y, z, coat, bevel) in enumerate([
            (1, 4, 0, self.black, 1.2), (1.6, 2.4, 2, self.copper if lit else self.steel, 1.1),
            (1.6, 0.9, 3.4, rim, 0.81), (3, 0.9, 4.3, face, 0.9),
        ]):
            self.panel("Key", inset, inset+y, w-2*inset, h-2*inset-4, 10-inset*0.45, z, coat, bevel)
        if lit:
            ink = material("Burnished groove", "a9561a", 0.28, 0.19)
            for sign in (1, -1):
                for n in range(3):
                    x = 15 + n*5
                    origin = 0 if sign == 1 else w
                    self.line((origin+x*sign, h/2+4), (origin+(x+5)*sign, h/2-6), 2.0, 5.3, ink)
        else:
            for sign in [-1, 1]:
                x = 6.5 if sign < 0 else w-6.5
                self.line((x, h/2-7), (x, h/2+4), 1.35, 5.2, self.trim)

    def frame(self):
        w, h = self.w, self.edge
        # A nine-slice keeps these corners at the same size as the review opens.
        for i, (inset, coat) in enumerate([
            (1, self.black), (2, self.copper), (3.25, self.steel), (5.5, self.black),
            (7.6, self.trim), (8.3, self.field),
        ]):
            self.panel("Fascia", inset, inset, w-inset*2, h-inset*2, 22-inset/2, i, coat, 0.52)
        for x, sx in ((0, 1), (w, -1)):
            for y, sy in ((0, 1), (h, -1)):
                def pt(u, v):
                    return x + sx*u, y + sy*v
                for k, m in enumerate([self.copper, self.black]):
                    self.card("Lug", [pt(u, v) for u, v in [(2+k, 28), (28, 2+k), (32-k, 9), (10, 32-k)]],
                              6+k, m, 1.1, 0.4)
                self.contact(*pt(11, 24), 1.9, 8.0)
                self.contact(*pt(24, 11), 1.9, 8.0)
                self.line(pt(15, 20), pt(20, 15), 2, 9, self.blue if sy > 0 else self.red)
                self.line(pt(33, 5), pt(68, 5), 1.55, 7, self.red if sy > 0 else self.trim)
        self.panel("Clasp", w/2-29, 1, 58, 12, 5, 6, self.steel, 0.72)
        self.jewel(w/2, 7, 5.1, 7.4, self.gold)
        self.jewel(w/2, 7, 3.3, 8.4, self.blue)
        for sign in [-1, 1]:
            for i in range(3):
                x = w/2+sign*(10+i*4)
                self.line((x, 9), (x+sign*2, 5), 1.7, 7.1, self.red)

    def chip(self, lit):
        # Same interrupted rim as the projected stack, seen square on.
        def point(r, angle, dy=0):
            return 28 + r*cos(angle), 27 + r*sin(angle) + dy
        def disc(radius, z, mat, dy=0, depth=1.8):
            self.card("Turned edge", [point(radius, tau*k/88, dy) for k in range(88)], z, mat, depth, 0.5)
        ring = self.sun if lit else self.trim
        face = enamel("Lit centre", "ffe68c", "ffbd44", "fc931f") if lit else enamel("Dark centre", "743038", "46182a", "310f25")
        edge = enamel("Blaze", "ff9131", "df471a", "951f16") if lit else self.steel
        disc(24.7, 0, self.black, 2.7)
        disc(24.5, 1, self.copper, 1.4)
        disc(24.3, 2, ring)
        disc(22.9, 3, edge)
        for i in range(8):
            a = tau * i / 8
            pts = [point(22.85, a+0.17-0.34*k/8) for k in range(9)]
            pts += [point(18, a-0.17+0.34*k/8) for k in range(9)]
            self.card("Inset", pts, 3.45, ring if lit else self.copper, 0.52, 0.15)
        disc(18.9, 4, self.copper if lit else self.black)
        disc(17.65, 5, self.sun if lit else self.trim)
        disc(16.8, 6, face)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    first = bpy.context.scene
    samples = int(sys.argv[-1]) if "--" in sys.argv else 80
    bpy.context.preferences.filepaths.save_version = 0
    out = WORK / "controls"
    out.mkdir(parents=True, exist_ok=True)
    for name, w, h in [
        ("panel", 360, 204), ("primary", 352, 58), ("secondary", 182, 51),
        ("unlit", 56, 56), ("lit", 56, 56),
    ]:
        control = Control(name, w, h)
        if name == "panel":
            control.frame()
        elif name in ("primary", "secondary"):
            control.keycap(name == "primary")
        else:
            control.chip(name == "lit")
        bake_settings(control.s, samples)
        control.s.render.filepath = str(out / (name + ".png"))
        bpy.ops.render.render(write_still=True)
        control.s.render.filepath = "//results/" + name
    bpy.data.scenes.remove(first)
    bpy.context.window.scene = bpy.data.scenes["panel"]
    bpy.ops.wm.save_as_mainfile(filepath=str(HERE / "hologram-controls.blend"), compress=True)


if __name__ == "__main__":
    main()
