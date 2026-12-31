"""Bake the two camera views without the swimmers, and the moving meshes in a shared atlas."""
from pathlib import Path
import os
import sys
import bpy
from mathutils import Matrix

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parents[1]
TABLE = HERE / "lily-pad-lounge.blend"
WORK = HERE.parents[2] / ".tmp/sto-1344"
os.environ["WORD_POKER_ART_WORK"] = str(WORK)
sys.path.insert(0, str(HERE.parent / "soup-of-the-day/source"))
from bake import configure, evaluated, geometry
from build import Table, one, find, label, remove_tree


def prepare(t):
    """Keep the notch clear and move the lotus inside the Wild card's left margin."""
    s = t.scene
    lotus = one(s, "Lotus")
    x, y, scale = (109, 196, 1.19) if t.wide else (34, 423, 0.65)
    lotus.location = t.point(x, y, 0.111)
    lotus.scale = (scale,) * 3
    for item in find(s, "Waterline"):
        if t.screen(item.location)[0] > t.w * 0.9:
            remove_tree(item)  # These two arcs move with the koi now.
    for item in find(s, "Beaded dew"):
        x, y = t.screen(item.location)
        if not t.wide and x < 110:
            item.location = t.point(x - 22, y + 35, 0.035)
    # Avoid a glint right over the right-hand seat on narrow phones.
    for item in find(s, "Bubble"):
        x, y = t.screen(item.location)
        if t.wide and y > 167:
            item.location = t.point(x + 4, y - 24, item.location.z)
    for item in s.objects:
        if label(item) in ("Koi", "Little sunfish", "Caudal fan"):
            item.animation_data_clear()
    s["Lily Pad Lounge"] = True
    s.frame_set(1)


def views():
    return sorted(bpy.data.scenes, key=lambda s: s.render.resolution_x)


def background(t, samples):
    s = t.scene
    s.frame_set(0)  # Neutral water and rig before the Blender preview starts.
    configure(s, samples)
    r = s.render
    r.resolution_x, r.resolution_y = (2000, 924) if t.wide else (924, 2000)
    r.image_settings.color_mode = "RGB"
    for item in [one(s, "Koi"), *find(s, "Little sunfish")]:
        for ob in item.children_recursive:
            ob.hide_render = True
    # Leave the flower's contact shadow and the five green sepals in the pond.
    for item in one(s, "Lotus").children:
        if label(item) != "Sepal stem":
            for ob in [item, *item.children_recursive]:
                ob.visible_camera = False
    r.filepath = str(WORK / (t.layout + ".png"))
    bpy.ops.render.render(write_still=True)


def cast(s):
    """The origin of each stamp is the joint that drives it in the game."""
    # Even a resting lattice changes vertex ordering in evaluated curves.
    cages = [m for ob in s.objects for m in ob.modifiers if m.name == "Swimming"]
    for cage in cages:
        cage.show_viewport = False
    s.frame_set(0)
    for name, root in [("Koi", one(s, "Koi")), ("Gold", one(s, "Little sunfish"))]:
        yield name, list(geometry(root))
    for cage in cages:
        cage.show_viewport = True
    s.frame_set(1)
    flower = one(s, "Lotus")
    core = []
    for item in flower.children:
        if label(item) in ("Golden heart", "Stamen"):
            core.extend(geometry(item, item.matrix_local))
    yield "Heart", core
    yield "Pearl", list(geometry(one(s, "The wishing pearl")))
    # Bake each petal along its own axis. Even the surfaces hidden at rest need colour.
    for i, tip in enumerate(petal_joints(s)):
        yield f"Petal{i}", [(tip.children[0], Matrix.Identity(4))]


def petal_joints(s):
    return sorted((ob for ob in one(s, "Lotus").children if label(ob) == "Open at payout"),
                  key=lambda ob: ob.name)


def stamp(name):
    if name.startswith("Petal"):
        i = int(name[5:])
        x, y = 171 + 341 * (i % 6), 1150 + 256 * (i // 6)
        return Matrix.Translation((x - 133, y, 0)) @ Matrix.Scale(216, 4)
    x, y, scale, angle = {
        "Koi": (295, 437, 267, 0), "Gold": (807, 437, 267, 0),
        "Heart": (1275, 596, 486, -0.32), "Pearl": (1778, 512, 412, -0.46),
    }[name]
    return Matrix.Translation((x, y, 0)) @ Matrix.Scale(scale, 4) @ Matrix.Rotation(angle, 4, "X")


def atlas(s, samples):
    bpy.context.window.scene = s
    s.frame_set(1)
    sheet = bpy.data.scenes.new("Koi and lotus")
    # 2048 px across eight Blender units. Stamp coordinates start at the lower left.
    place = Matrix.Translation((-4, -4, 0)) @ Matrix.Scale(1 / 256, 4)
    for name, parts in cast(s):
        for ob, local in parts:
            item = bpy.data.objects.new(ob.name, bpy.data.meshes.new_from_object(evaluated(ob)))
            item.matrix_world = place @ stamp(name) @ local
            item.visible_shadow = False
            sheet.collection.objects.link(item)
    for light in s.objects:
        if light.type == "LIGHT" and not light.parent:
            sheet.collection.objects.link(light)
    sheet.world = s.world
    bpy.context.window.scene = sheet
    sheet.render.engine = "CYCLES"
    sheet.view_settings.view_transform = s.view_settings.view_transform
    sheet.render.resolution_x = sheet.render.resolution_y = 2048
    sheet.render.film_transparent = True
    sheet.render.image_settings.color_mode = "RGBA"
    configure(sheet, samples)
    cam = bpy.data.cameras.new("Pigments")
    cam.type, cam.ortho_scale = "ORTHO", 8
    sheet.camera = bpy.data.objects.new(cam.name, cam)
    sheet.collection.objects.link(sheet.camera)
    sheet.camera.location = (0, 0, 16)
    sheet.render.filepath = str(WORK / "cast.png")
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
    samples = int(args[0]) if args else 96
    WORK.mkdir(parents=True, exist_ok=True)
    scenes = views()
    if not scenes[0].get("Lily Pad Lounge"):
        for scene in scenes:
            bpy.context.window.scene = scene
            scene.frame_set(1)
            prepare(Table(scene))
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.wm.save_as_mainfile(filepath=str(TABLE), compress=True)
    if "cast" not in args:
        for scene in scenes:
            bpy.context.window.scene = scene
            background(Table(scene), samples)
    if "water" not in args:
        atlas(scenes[1], samples)
