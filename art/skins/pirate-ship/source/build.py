"""Author a separate STO-1337 edition of the revision, in memory, from the supplied Blender file."""
from pathlib import Path
import math
import sys
import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parents[1]
WORK = HERE.parents[2] / ".tmp" / "sto-1337"
sys.path.insert(0, str(HERE / "source"))
sys.dont_write_bytecode = True
from ocean import make_ocean, make_visitors

def find(scene, name):
    return [o for o in scene.objects if o.name.split(".")[0] == name]

def one(scene, name):
    [item] = find(scene, name)
    return item

def color(rgb):
    return tuple((int(rgb[k:k+2], 16) / 255) ** 2.2 for k in (0,2,4)) + (1,)

def finish(ob, rgb, roughness=.68, metal=.03):
    m = ob.active_material.copy()
    m.name = "Night watch · " + ob.name
    m.diffuse_color = color(rgb)
    shader = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    socket = shader.inputs["Base Color"]
    for link in list(socket.links):
        m.node_tree.links.remove(link)
    socket.default_value = m.diffuse_color
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metal
    ob.active_material = m

class Table:
    def __init__(self, scene):
        self.scene = scene
        self.wide = scene.render.resolution_x > scene.render.resolution_y
        self.layout = "landscape" if self.wide else "portrait"
        self.w, self.h = (844,390) if self.wide else (390,844)
        self.eye = scene.camera.matrix_world.translation
        self.rot = scene.camera.matrix_world.to_3x3()
        self.f = scene.camera.data.lens / scene.camera.data.sensor_height * self.h

    def point(self, x, y, z=0):
        ray = self.rot @ Vector((x-self.w/2, self.h/2-y, -self.f))
        return self.eye + ray * ((z-self.eye.z) / ray.z)

    def place(self, ob, x, y, size=None, angle=None):
        z = ob.matrix_world.translation.z
        ob.location = ob.parent.matrix_world.inverted() @ self.point(x,y,z) if ob.parent else self.point(x,y,z)
        if size is not None:
            ob.scale = (size,) * 3
        if angle is not None:
            ob.rotation_euler.z = angle

    def screen(self, point):
        ray = self.rot.transposed() @ (point - self.eye)
        return (self.w/2-ray.x*self.f/ray.z, self.h/2+ray.y*self.f/ray.z)

def chart(t):
    s, wide = t.scene, t.wide
    # Pull the letterpress border upwards just enough for the final-stage board.
    paper = one(s, "Chart")
    if not wide:
        paper.scale.x *= 1.031
        paper.scale.y *= 1.008
        paper.location.y += .021
    bpy.context.view_layer.update()
    rose = one(s, "Wind rose")
    cross = one(s, "Buried treasure")
    if wide:
        t.place(rose, 266, 211, .62)
        t.place(cross, 608, 132, .84)
    else:
        t.place(rose, 303, 460, .792)
        t.place(cross, 333.2, 226.6, .67)
        for corner in find(s,"Corner fleuron"):
            if corner.location.x>0 and corner.location.y>0:
                corner.scale *= .34
    for dash in find(s, "Painted route"):
        for v in dash.data.vertices:
            x,y = t.screen(paper.matrix_world @ v.co)
            # Preserve the hand-drawn dashed line. Ease the last part towards its new mark.
            if wide:
                if x > 533:
                    x = 533 + (x-533)*.75
                    y += (x-533)*.183
                if x < 230 and y > 146:
                    x -= 15*math.exp(-((y-205)/44)**2)
            else:
                if x > 230 and y < 250:
                    x += (x-230)*.057
                    y -= (x-230)*.019
                if y < 240:
                    y -= min(4, (240-y)*.18)
            v.co = paper.matrix_world.inverted() @ t.point(x,y,(paper.matrix_world @ v.co).z)
    # A lateen sail colour in the brass ink and a softer vermilion brush stroke.
    dashes = find(s,"Painted route")
    finish(dashes[0], "e88b4e", .82)
    for ob in dashes[1:]:
        ob.active_material = dashes[0].active_material
    for i, ob in enumerate(find(s,"Vermilion cross")):
        # The previous two coplanar strokes made a black square at the crossing in Cycles.
        ob.location.z += .006*i
        finish(ob, "ff4336" if i else "ff3629", .69)

def deck(t):
    s = t.scene
    for name, shade in [("Low handrail","3c2636"), ("Copper edge","824536"), ("Dark gunwale","29192b")]:
        finish(one(s,name), shade, .84)
    for p in find(s,"End post"):
        if t.wide:
            t.place(p, 10 if p.location.x < 0 else 834, 64, .57)
        else:
            p.scale *= .72
            p.location.x *= 1.007
    for rope in find(s,"Lashing"):
        finish(rope, "91502d")
    for cap in find(s,"Cap"):
        finish(cap, "824329", .55)
    # Stow the lookout's kit together above the wager panel. Keep the hero halo clear.
    lamp, spyglass = one(s,"Brass lantern"), one(s,"Spyglass")
    if t.wide:
        t.place(lamp, 682, 144, .835, -.24)
        t.place(spyglass, 624, 167, .82, .269)
        shots = [(674,173), (699,175), (687,162)]
    else:
        t.place(lamp, 353, 301, .915, -.32)
        t.place(spyglass, 350, 373, .735, .35)
        shots = [(336,337), (363,341), (351,328)]
    bpy.context.view_layer.update()
    for ball,(x,y) in zip(sorted(find(s,"Cannonball"),key=lambda o:o.name),shots):
        t.place(ball,x,y)
    one(s,"Lantern pool").data.animation_data_clear()
    one(s,"Lantern pool").data.energy = 37
    coffer = one(s,"Coffer")
    if t.wide:
        t.place(coffer, 117, 214, .975, .224)
    else:
        t.place(coffer, 49.4, 421, .668, .125)
        # Keep the spill tucked under the lip, clear of the Wild card even after a word is made.
        for coin in coffer.children:
            if coin.name.startswith("Doubloon"):
                coin.location.x -= .191
                coin.location.y -= .035
    # Keep the same gold spill on both tables so the asset can reuse the sculpt.
    if t.wide:
        portrait = next(sc for sc in bpy.data.scenes if sc.render.resolution_x == 780)
        coins = lambda o: sorted((v for v in o.children if v.name.startswith("Doubloon")), key=lambda v:v.name)
        for source, target in zip(coins(one(portrait,"Coffer")), coins(coffer)):
            target.matrix_basis = source.matrix_basis.copy()

def bake_settings(s, samples):
    prefs = bpy.context.preferences.addons["cycles"].preferences
    if any(d.type == "CUDA" for d in prefs.get_devices_for_type("CUDA")):
        prefs.compute_device_type = "CUDA"
        for d in prefs.devices:
            d.use = d.type == "CUDA"
        s.cycles.device = "GPU"
    s.render.threads_mode = "FIXED"
    s.render.threads = 8
    s.cycles.samples = samples

def main():
    assert Path(bpy.data.filepath).name == "pirate.blend", "Start with art/table-scene-revisions/pirate.blend"
    WORK.mkdir(parents=True,exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0
    for s in sorted(bpy.data.scenes, key=lambda sc:sc.render.resolution_x):
        bpy.context.window.scene = s
        s.frame_set(1)
        t = Table(s)
        chart(t)
        deck(t)
        make_ocean(t)
        make_visitors(t)
        s.frame_start = 1
        s.frame_end = 289
        s.timeline_markers.new("Sea · one turn",frame=289)
        s.frame_set(1)
        s.render.filepath = "//renders/" + t.layout + "-"
        print("ART",s.name,s.statistics(bpy.context.view_layer),flush=True)
    bpy.context.window.scene = min(bpy.data.scenes, key=lambda sc: sc.render.resolution_x)
    bpy.ops.wm.save_as_mainfile(filepath=str(HERE/"pirate-ship.blend"), compress=True, relative_remap=False)
    if "--" in sys.argv:
        _, pct, samples, *frames = sys.argv[sys.argv.index("--"):]
        for s in bpy.data.scenes:
            bpy.context.window.scene = s
            t = Table(s)
            bake_settings(s, int(samples))
            s.render.resolution_percentage = int(pct)
            s.render.use_persistent_data = True
            for f in frames:
                s.frame_set(int(f))
                s.render.filepath = str(WORK/(t.layout+"-art-"+f+".png"))
                bpy.ops.render.render(write_still=True)

if __name__ == "__main__":
    main()
