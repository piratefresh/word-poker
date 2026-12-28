"""Author both table rigs in a copy of the revision. Start Blender on holo.blend."""

from pathlib import Path
import math
import sys
import bpy
from mathutils import Matrix, Vector

HERE = Path(__file__).resolve().parents[1]
WORK = HERE.parents[2] / ".tmp" / "sto-1339"
sys.path.insert(0, str(HERE / "source"))
sys.dont_write_bytecode = True
from math import sin, pi, tau

POSES = (1, 39, 78, 117, 219)
TABLE = HERE / "hologram-table.blend"


def find(scene, name):
    return [o for o in scene.objects if o.name.split(".")[0] == name]


def one(scene, name):
    [item] = find(scene, name)
    return item


def color(rgb):
    return tuple((int(rgb[k : k + 2], 16) / 255) ** 2.2 for k in (0, 2, 4)) + (1,)


class Table:
    def __init__(self, scene):
        self.scene = scene
        self.wide = scene.render.resolution_x > scene.render.resolution_y
        self.layout = "landscape" if self.wide else "portrait"
        self.w, self.h = (844, 390) if self.wide else (390, 844)
        self.eye = scene.camera.matrix_world.translation
        self.rot = scene.camera.matrix_world.to_3x3()
        self.f = scene.camera.data.lens / scene.camera.data.sensor_height * self.h

    def point(self, x, y, z=0):
        ray = self.rot @ Vector((x - self.w / 2, self.h / 2 - y, -self.f))
        return self.eye + ray * ((z - self.eye.z) / ray.z)

    def screen(self, point):
        ray = self.rot.transposed() @ (point - self.eye)
        return (self.w / 2 - ray.x * self.f / ray.z, self.h / 2 + ray.y * self.f / ray.z)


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


def label(ob):
    return ob.name.split(".")[0]


def material(name, rgb, shine=0, emission=0):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.diffuse_color = color(rgb)
    p = m.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = m.diffuse_color
    p.inputs["Roughness"].default_value = 0.83 - shine * 0.42
    p.inputs["Metallic"].default_value = shine
    p.inputs["Emission Color"].default_value = m.diffuse_color
    p.inputs["Emission Strength"].default_value = emission
    return m


# Projector origins, in points on the captured screen. The west focus leaves room
# for the Wild power. Raise tucks the east focus above the preset buttons.
def placements(wide):
    if wide:
        return ((114, 214, 1.01), (713, 149, 0.85), (666, 155, 0.626))
    return ((44, 433, 0.65), (345, 386, 0.67), (350, 366, 0.542))


def remove_tree(obj):
    for child in list(obj.children):
        remove_tree(child)
    bpy.data.objects.remove(obj, do_unlink=True)


def empty(parent, name, z=0):
    ob = bpy.data.objects.new(name, None)
    ob.empty_display_size = 0.1
    ob.parent = parent
    ob.location.z = z
    parent.users_collection[0].objects.link(ob)
    return ob


def tint(name, rgb, emission, metal=0.12, rough=0.38):
    mat = bpy.data.materials[name]
    p = mat.node_tree.nodes.get("Principled BSDF")
    mat.diffuse_color = color(rgb)
    p.inputs["Base Color"].default_value = color(rgb)
    p.inputs["Metallic"].default_value = metal
    p.inputs["Roughness"].default_value = rough
    p.inputs["Emission Color"].default_value = color(rgb)
    p.inputs["Emission Strength"].default_value = emission


def finish():
    # Leave cool ink in the shadow of the metal. The lacquered edge reflects
    # the same orange as the ordinary wooden rack. Only the pilot lamps are blue.
    for name, hues in {
        "Burgundy glass": ("230f20", "680f1a"),
        "Dusk behind the seats": ("0e0a1c", "30132d"),
        "Anodised violet": ("140e21", "412034"),
    }.items():
        mat = bpy.data.materials[name]
        nodes = mat.node_tree.nodes
        ramp = nodes["Color Ramp"].color_ramp
        for stop, rgb in zip(ramp.elements, hues):
            stop.color = color(rgb)
        p = nodes.get("Principled BSDF")
        if name == "Burgundy glass":
            p.inputs["Roughness"].default_value = 0.46
            p.inputs["Emission Color"].default_value = color("3d0813")
            p.inputs["Emission Strength"].default_value = 0.20
            p.inputs["Metallic"].default_value = 0.13
        if name == "Dusk behind the seats":
            p.inputs["Emission Color"].default_value = color("230e20")
            p.inputs["Emission Strength"].default_value = 0.36
    for lamp, rgb, power in [("Rose pulse", "ff4124", 0.65), ("Gold pulse", "ff5a22", 0.85)]:
        bpy.data.materials[lamp].node_tree.animation_data_clear()
        tint(lamp, rgb, power)
    tint("Pigment · 7f2533", "7b2730", 0.10, 0.04, 0.6)
    tint("Pigment · 46edd5", "78d7ce", 0.48)
    tint("Pigment · 916ee8", "703344", 0.16)
    tint("Pigment · bd6143", "cf7041", 0.10, 0.49, 0.29)
    tint("Sunlit brass", "f6ac54", 0.19, 0.46, 0.28)
    tint("Beaten copper", "ab4828", 0.11, 0.49, 0.27)


def shafts(t):
    # A handful of tapered light shafts in the well, alpha falling to zero at
    # either side. These are rendered once into the opaque glass atlas.
    m = bpy.data.materials.new("Afterglow in the well")
    m.use_nodes = True
    nodes = m.node_tree.nodes
    links = m.node_tree.links
    nodes.clear()
    attr = nodes.new("ShaderNodeAttribute")
    attr.attribute_name = "Falloff"
    light = nodes.new("ShaderNodeEmission")
    light.inputs["Color"].default_value = color("e4664a")
    light.inputs["Strength"].default_value = 0.088
    mix = nodes.new("ShaderNodeMixShader")
    links.new(attr.outputs["Fac"], mix.inputs[0])
    links.new(nodes.new("ShaderNodeBsdfTransparent").outputs[0], mix.inputs[1])
    links.new(light.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], nodes.new("ShaderNodeOutputMaterial").inputs[0])
    well = one(t.scene, "Under the cabinet")
    for n, x in enumerate(([46, 118, 295, 523, 726, 798] if t.wide else [29, 94, 194, 296, 361])):
        z = -1.85 + n * 0.03
        verts, faces, weights = [], [], []
        for j in range(6):
            y = -8 + (187 if t.wide else 292) * j / 5
            tilt = (t.w / 2 - x) / t.w
            for i in range(21):
                u = (i - 10) / 10
                dx = u * (23 + 9 * (n % 3)) * (1 + j * 0.08)
                k = len(verts)
                verts.append(t.point(x + tilt * y * 0.4 + dx, y, z))
                weights.append((1 - abs(u)) ** 2.2 * (sin((0.145 + 0.855 * j / 5) * pi) ** 1.55))
                if i and j:
                    faces.append((k - 22, k - 1, k, k - 21))
        mesh = bpy.data.meshes.new("Raking light")
        mesh.from_pydata(verts, [], faces)
        mesh.attributes.new("Falloff", "FLOAT", "POINT").data.foreach_set("value", weights)
        mesh.materials.append(m)
        ob = bpy.data.objects.new("Raking light", mesh)
        well.users_collection[0].objects.link(ob)
        ob.visible_shadow = False


def frame(scene):
    # No lamps, controls or machinery in the seat row. The well gets a few
    # soft slits of light, narrowing toward the top of the screen.
    for name in ("Service well", "Floating pixel", "Projector light shaft", "Bay light"):
        for ob in find(scene, name):
            remove_tree(ob)
    for light in scene.objects:
        if light.type != "LIGHT":
            continue
        power, rgb = {
            "Key · apricot": (720, "ffd3a7"),
            "Fill · sky": (420, "d7bdff"),
            "Edge · backlight": (384, "c68dff"),
            "Local glow": (4, "ff6426"),
        }[label(light)]
        light.data.energy = power
        light.data.color = color(rgb)[:3]
    for grid in find(scene, "Fine grid"):
        grid.data.bevel_depth *= 0.83
    for ob in find(scene, "Distance scale"):
        ob.data.bevel_depth *= 0.8
    shafts(Table(scene))
    # A wider dead zone at the front gives the tray and primary button a seat.
    case = one(scene, "Cut-corner chassis")
    if scene.render.resolution_x < scene.render.resolution_y:
        case.scale.x = 0.967
        case.scale.y = 1.007
        case.location.y -= 0.245
    else:
        case.scale.x = 1.007
        case.scale.y = 1.025
        case.location.y -= 0.02
    bpy.context.view_layer.update()


def beam_frame(t, dock, tilt):
    # Keep the light columns vertical in both off-axis views. A small tilt
    # presents the top faces to the player without hiding the chip edges.
    focus = dock.matrix_world @ Vector((0, 0, 0.52))
    eye = (t.eye - focus).normalized()
    up = eye.cross(t.rot.col[0]).normalized()
    right = up.cross(eye)
    basis = Matrix((right, up, eye)).transposed() @ Matrix.Rotation(-tilt, 3, "X")
    return dock.matrix_world.to_quaternion().inverted() @ basis.to_quaternion()


def put(t, dock, spec):
    x, y, scale = spec
    dock.location = t.point(x, y, 0.055)
    dock.scale = (scale,) * 3
    bpy.context.view_layer.update()


def key(ob, frame, *properties):
    for prop in properties:
        ob.keyframe_insert(data_path=prop, frame=frame)


def ease(x):
    p = max(0, min(1, x))
    return p * p * (3 - 2 * p)


def lift(f):
    # A scan at the deal, then a complete rest between streets. Each pass
    # ends in register, so reduced motion can cut to any settled marker.
    for a, b in zip(POSES, POSES[1:4]):
        if a <= f < b:
            return sin(pi * (f - a) / (b - a)) ** 2
    return 0.0


def focus(t, dock, left):
    s = t.scene
    tilt = 0.71 if left else 0.965
    pivot = empty(dock, "Prism axis" if left else "Stack axis", 0.52)
    pivot.rotation_mode = "QUATERNION"
    pivot.rotation_quaternion = beam_frame(t, dock, tilt)
    # The beam widens from the luminous centre of the projector.
    light = next(ch for ch in dock.children if label(ch) == "Beam of light")
    light.parent = pivot
    light.location.z = -0.52
    light.scale.xy = (0.75, 0.75)
    for child in list(dock.children):
        if label(child) in {"Glint", "W · projection"} or child.name.startswith("Holographic chip "):
            child.parent = pivot
            child.animation_data_clear()
    if left:
        block = one(s, "W · projection")
        # Group the ruled scan lines independently of the turning letter.
        sweep = empty(block, "Scan carriage")
        for line in find(s, "Scan line"):
            line.parent = sweep
            line.data.bevel_depth *= 0.78
        for f in range(1, POSES[-1] + 1):
            u = f - POSES[3]
            rise = ease(u / 29) - ease((u - 32) / 39)
            settle = ease((u - 60) / 12) - ease((u - 72) / 12)
            move = lift(f)
            block.location = (0, 0, 1.0 + move * 0.072 + 0.72 * rise + 0.11 * ease(u / 40) - 0.048 * settle)
            block.rotation_euler = (
                0.16 * rise,
                0.095 * rise,
                -0.34 + 0.048 * move + tau * ease(u / 75) + 0.075 * settle,
            )
            sweep.location.z = 0.076 * (move + rise) - 0.024 * settle
            key(sweep, f, "location")
            key(block, f, "location", "rotation_euler")
    else:
        for i, disc in enumerate(chips(s)):
            z = 0.435 + 0.271 * i
            yaw = (i % 3 - 1) * 0.18
            if i < 2:
                disc.location = (0, 0, z)
                disc.rotation_euler = (0, 0, yaw)
                continue
            # Tilt almost edge-on for arrival. A parabola carries it into
            # contact, with a shorter rebound before the next chip lands.
            start, frames = ((129, 32), (147, 31), (162, 31))[i - 2]
            drop = frames - 8
            for j in range(frames + 1):
                travel = min(1, j / drop)
                hit = max(0, (j - drop) / 8)
                bounce = 4 * hit * (1 - hit)
                gap = (1.11 if t.wide else 1.48) * (1 - travel**2) + 0.064 * bounce
                size = max(0.0001, ease(j / 6))
                pitch = (1 - ease(travel)) * (-0.50 if i == 3 else 0.43)
                disc.location = (0.085 * pitch, 0, z + gap)
                disc.rotation_euler = (pitch, 0.51 * pitch, yaw + 1.42 * (1 - ease(travel)))
                disc.scale = (size,) * 3
                key(disc, start + j, "location", "rotation_euler", "scale")
    for n, star in enumerate(sorted((o for o in pivot.children if label(o) == "Glint"), key=lambda o:o.name)):
        x, y, z = [(-0.84, 0.1, 1.7), (0.84, -0.13, 1.42), (0.63, 0.23, 2.1)][n]
        star.location = (x, y, z + (0.26 if left else 0))
        star.rotation_euler = (tilt, 0, -0.13)
        start = (156 if left else 178) + (2, 8, 0)[n]
        for j in range(27):
            size = max(0.0001, (0.81, 0.63, 1.0)[n] * sin(pi * j / 26) ** 2)
            star.scale = (size,) * 3
            key(star, start + j, "scale")


def chips(scene):
    return sorted((o for o in scene.objects if o.name.startswith("Holographic chip ")), key=lambda o:o.name)


def rim(scene, deck):
    # Two narrow hot filaments spread around the perimeter, meeting at
    # the last impact. Shape keys are exported intact for plain glTF players.
    gold = material("Honey core", "ffbe42", 0.14, 1.8)
    outer = material("Honey edge", "ff9424", 0.21, 1.12)
    vertices, faces, accents, times = [], [], [], []
    for track in find(scene, "Chamfered inlay"):
        if track.active_material.name not in {"Gold pulse", "Rose pulse"}:
            continue
        p = [v.co.copy() for v in track.data.vertices]
        for i in range(8):
            j = (i + 1) % 8
            steps = max(3, math.ceil((p[i] - p[j]).length / 0.21))
            for step in range(steps + 1):
                u = step / steps
                a = p[i].lerp(p[j], u)
                b = p[i + 8].lerp(p[j + 8], u)
                distance = 0.5 + 0.5 * a.x / p[2].x
                # Lead the sweep up and down the long straight portions.
                if i in [2, 6]:
                    edge = abs(2 * u - 1)
                    distance = (1 - 0.18 * (1 - edge)) if i == 2 else (0.18 * edge)
                else:
                    distance = 0.18 + distance * 0.64
                for q in (-0.02, 0.19, 0.81, 1.02):
                    v = a.lerp(b, q)
                    v.z += 0.0017
                    vertices.append(v)
                    times.append((distance, a.lerp(b, 0.5)))
                if step:
                    k = len(vertices) - 8
                    for layer in range(3):
                        faces.append((k, k+4, k+5, k+1))
                        k += 1
                        accents.append(0 if layer == 1 else 1)
    me = bpy.data.meshes.new("Gold chase")
    me.from_pydata(vertices, [], faces)
    me.materials.append(gold)
    me.materials.append(outer)
    me.polygons.foreach_set("material_index", accents)
    ob = bpy.data.objects.new("Gold chase", me)
    deck.users_collection[0].objects.link(ob)
    ob.parent = deck
    ob.shape_key_add(name="Unlit")
    # Light the track by growing the cross section. No full-screen transparent pass.
    basis = ob.data.shape_keys.key_blocks[0]
    for v, (_, middle) in zip(basis.data, times):
        v.co = middle
        v.co.z += 0.0017
    for i in range(1, 9):
        target = ob.shape_key_add(name="Section %02d" % i, from_mix=False)
        for k, (distance, mid) in enumerate(times):
            fraction = ease((i / 8 * 1.16 - distance) / 0.16)
            target.data[k].co = basis.data[k].co.lerp(vertices[k], fraction)
        for delta, value in [(-1, 0.0), (0, 1.0), (1, 0.0)]:
            if i == 8 and delta == 1:
                continue
            target.value = value
            target.keyframe_insert("value", frame=124 + (i + delta) * 8.5)
    me.update()


def main():
    assert Path(bpy.data.filepath).name == "holo.blend"
    WORK.mkdir(parents=True, exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0
    finish()
    for s in sorted(bpy.data.scenes, key=lambda scene: scene.render.resolution_x):
        bpy.context.window.scene = s
        s.frame_set(1)
        t = Table(s)
        s.render.fps = 60
        s.frame_end = POSES[-1]
        s.timeline_markers.clear()
        for f, title in zip(POSES + (129, 147, 162, 192), ["Preflop", "Flop", "Turn", "River", "Win settled", "Chip 1", "Chip 2", "Chip 3", "Gold"]):
            s.timeline_markers.new(title, frame=f)
        frame(s)
        for left, name, spec in zip([True, False], ["Letter projector", "Chip projector"], placements(t.wide)):
            dock = one(s, name)
            put(t, dock, spec)
            focus(t, dock, left)
        rim(s, one(s, "Cut-corner chassis"))
        s.frame_set(219)
        s.render.filepath = "//" + t.layout
        print(s.name, s.statistics(bpy.context.view_layer), flush=True)
    bpy.context.window.scene = min(bpy.data.scenes, key=lambda sc: sc.render.resolution_x)
    bpy.ops.wm.save_as_mainfile(filepath=str(TABLE), compress=True, relative_remap=False)
    if "--" in sys.argv:
        pct, samples, *frames = sys.argv[sys.argv.index("--") + 1 :]
        for s in bpy.data.scenes:
            bpy.context.window.scene = s
            t = Table(s)
            bake_settings(s, int(samples))
            s.render.resolution_percentage = int(pct)
            s.render.use_persistent_data = True
            for f in frames:
                s.frame_set(int(f))
                s.render.filepath = str(WORK / (t.layout + "-art-" + f + ".png"))
                bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    main()
