"""Orthographic controls. The viewer keeps all text, hit areas and state live."""

from math import cos, sin, tau
from pathlib import Path
import sys
import bpy

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build import WORK, HERE, bake_settings, material, color
from results import Workshop, rounded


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


class Control(Workshop):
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
        s.world = bpy.data.worlds.new("Rosewood bounce")
        s.world.color = (0.21, 0.145, 0.14)
        cam = bpy.data.cameras.new("Orthographic")
        cam.type, cam.ortho_scale, cam.sensor_fit = "ORTHO", h / 50, "VERTICAL"
        s.camera = bpy.data.objects.new("Lens", cam)
        self.stock.objects.link(s.camera)
        s.camera.location = (0, 0, 10)
        for index, (x, y, z, size, watts, hue) in enumerate([
            (-1.65, 2.8, 4.5, 4.6, 342, (1, 0.91, 0.8)),
            (3.5, -1.8, 3.3, 2.7, 161, (0.67, 0.72, 1)),
            (-5.8, -1.4, 2.45, 3.2, 116, (1, 0.48, 0.21)),
        ]):
            lamp = bpy.data.lights.new("Strip " + str(index), "AREA")
            lamp.energy, lamp.size, lamp.color = watts, size, hue
            ob = bpy.data.objects.new(lamp.name, lamp)
            self.stock.objects.link(ob)
            ob.location = (x, y, z)
            ob.rotation_euler = (-ob.location).to_track_quat("-Z", "Y").to_euler()
        self.umber = material("Chestnut", "54182b", 0.08, 0.16)
        self.plum = material("Plum shadow", "26102e", 0.18, 0.11)
        self.berry = enamel("Turned plum", "693968", "47244d", "361636")
        self.cream = material("Silk thread", "fff5c4", 0.05, 0.39)
        self.honey = enamel("Honey", "ffe48e", "ffbf4d", "ec8a20")
        self.gold = enamel("Brass", "ffda85", "ee9027", "b14a16")
        self.thread = material("Coral cotton", "ab634c", 0.08, 0.14)
        self.violet = enamel("Violet", "9361b1", "753b87", "462553")

    def frame(self):
        w, h = self.w, self.edge
        linen = material("Flax", "ffe6ac", 0.04, 0.32)
        nodes, links = linen.node_tree.nodes, linen.node_tree.links
        pattern = nodes.new("ShaderNodeTexNoise")
        pattern.inputs["Scale"].default_value = 174
        pattern.inputs["Detail"].default_value = 1.8
        to_hue = nodes.new("ShaderNodeValToRGB")
        ramp = to_hue.color_ramp
        ramp.elements[0].color = color("e9af78")
        ramp.elements[1].color = color("ffeaba")
        links.new(pattern.outputs["Fac"], to_hue.inputs[0])
        links.new(to_hue.outputs[0], nodes["Principled BSDF"].inputs["Base Color"])
        self.panel("Binding", 1, 4, w-2, h-5, 24, 1, self.umber, 3)
        self.panel("Woven return", 1, 0.5, w-2, h-5, 24, 3, self.thread, 2)
        self.panel("Patch", 2.5, 1.5, w-5, h-8, 23, 5, linen, 3.2)
        self.seam(10, 9, w-20, h-23, 16, 5.6, self.thread, 0.63, 6.4)
        # Two real buttons hold the patch down, in the same colours as the
        # buttons next to the Q. The middle stays free for the live title.
        for i, x in enumerate((27, w-27)):
            shade = material("Teal rim", "115052", 0.24, 0.42) if i == 0 else self.umber
            tone = enamel("Sea glass", "49dec5", "15a598", "277986") if i == 0 else enamel(
                "Coral", "ff8b7f", "f44e55", "ab263d")
            self.disc("Spool edge", x, 29, 12, 7, shade, 1.2)
            self.disc("Sewing button", x, 27, 12, 9, tone, 1.3)
            self.cord("Ring", [(x+9*cos(j*tau/40), 27+9*sin(j*tau/40)) for j in range(40)],
                      0.45, 9.2, shade, True)
            for dx in (-3, 3):
                for dy in (-3, 3):
                    self.disc("Hole", x+dx, 27+dy, 1.55, 9.3, shade, 0.24)
                self.cord("Thread", [(x+dx, 24), (x+dx, 30)], 0.73, 9.9, self.cream)

    def keycap(self, primary):
        w, h = self.w, self.edge
        shadow, lower, top, outline = ((self.umber, self.gold, self.honey, self.cream) if primary
                                      else (self.plum, self.violet, self.berry, self.thread))
        self.panel("Toe", 1, 5, w-2, h-6, 17, 0, shadow, 2.7)
        self.panel("Side", 1, 1, w-2, h-5, 17, 2, lower, 2.3)
        self.panel("Key", 2, 1, w-4, h-9, 16, 3.5, top, 3.8)
        if primary:
            self.cord("Gold piping", rounded(6, 5, w-12, h-17, 12), 0.73, 4, outline, True)
            for edge in (23, w-23):
                self.jewel(edge, h/2-3.4, 7.2, 4, self.gold)
                self.jewel(edge+0.2, h/2-4.5, 5.3, 4.4, self.cream)
        else:
            self.seam(6.5, 5.5, w-13, h-18, 12, 4.2, outline, 0.54, 6)

    def button(self, lit):
        # Pairs of thread holes leave the numeral legible in the well.
        ring, dark, face = (self.gold, self.umber, self.honey) if lit else (self.violet, self.plum, self.berry)
        self.disc("Contact", 28, 30, 24.4, 0, dark, 1.2)
        self.disc("Shank", 28, 28, 24.6, 2, ring, 1.3)
        self.disc("Cuff", 28, 26, 24.6, 4, face, 1.6)
        self.disc("Well", 28, 26, 20.2, 4.2, ring, 0.62)
        self.disc("Resin", 28, 26.3, 18.8, 4.7, face, 0.73)
        for dx in (-13.8, 13.8):
            for y in (21, 31):
                self.disc("Hole", 28+dx, y, 2.2, 5.2, dark, 0.42)
            self.cord("Thread", [(28+dx, 21), (28+dx, 31)], 0.85, 5.9,
                      self.cream if lit else self.violet)
        if lit:
            self.jewel(44.4, 9.6, 4.7, 6.5, self.cream)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    first = bpy.context.scene
    samples = int(sys.argv[-1]) if "--" in sys.argv else 80
    bpy.context.preferences.filepaths.save_version = 0
    out = WORK / "controls"
    out.mkdir(parents=True, exist_ok=True)
    for name, w, h in [
        # Render every silhouette at its layout size. Sliced borders show through
        # the linen when the preview is scaled by a fractional device ratio.
        ("panel", 366, 188), ("panel-open", 366, 395),
        ("panel-wide", 460, 202), ("panel-wide-open", 460, 333),
        ("primary", 356, 54), ("primary-wide", 328, 58),
        ("secondary", 142, 48), ("secondary-wide", 128, 50),
        ("seat", 208, 48), ("seat-wide", 194, 50),
        ("unlit", 56, 56), ("lit", 56, 56),
    ]:
        control = Control(name, w, h)
        if name.startswith("panel"):
            control.frame()
        elif name.startswith(("primary", "secondary", "seat")):
            control.keycap(name.startswith("primary"))
        else:
            control.button(name == "lit")
        bake_settings(control.s, samples)
        control.s.render.filepath = str(out / (name + ".png"))
        bpy.ops.render.render(write_still=True)
        control.s.render.filepath = "//results/" + name
    bpy.data.scenes.remove(first)
    bpy.context.window.scene = bpy.data.scenes["panel"]
    bpy.ops.wm.save_as_mainfile(filepath=str(HERE / "sofa-controls.blend"), compress=True)


if __name__ == "__main__":
    main()
