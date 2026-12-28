"""Two fixed-camera Cycles bakes and a common orthographic UV sheet for the actors."""
from pathlib import Path
from math import pi
import sys
import bpy
from mathutils import Matrix, Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build import TABLE, WORK, Table, bake_settings, children, label, one, parts


def pieces(scene):
    """One rigid group per joint. Give hidden surfaces their own space so that
    an ear can fold down and eyes can close without leaving an afterimage."""
    items = parts(scene)
    for name in ("Peach", "Lilac"):
        body = children(items[name], "Dust bunny")[0]
        yield name, body, ("Ear", "Blink")
        for i, ear in enumerate(sorted(children(body, "Ear"), key=lambda o: o.location.x)):
            yield name + "Ear" + str(i), ear, ()
        yield name + "Eyes", children(body, "Blink")[0], ()
    for name in ("Marble", "Crayon"):
        yield name, items[name], ()
    yield "Vacuum", one(scene, "Robot"), ("Whisk",)


def surfaces(root, exclude=()):
    if label(root) in exclude:
        return
    if root.type in ("MESH", "CURVE"):
        yield root
    for obj in root.children:
        yield from surfaces(obj, exclude)


def stamp(name, index):
    # The orthographic capture is in each joint's local coordinates. For the
    # vacuum look straight down so the small embossed glyph can steer freely.
    angle = {"Crayon": -pi/2, "Vacuum": -0.21, "Marble": -0.395}.get(name, -0.25)
    scale = {"Crayon": 0.57, "Vacuum": 0.82, "Marble": 1.28,
             "Peach": 1.08, "Lilac": 1.08}.get(name, 1.85)
    center = Vector((0, 0.38 if "Ear" in name else 0, 0.66 if name == "Marble" else 0))
    if name == "Crayon":
        center.z = 0.13
    if name in ("Peach", "Lilac"):
        center = Vector((0, 0.15, 0.11))
    if "Ear" in name:
        angle = 0.06
    p = Vector((2 * (index % 4) - 3, 3 - 2 * (index // 4), 0))
    return (Matrix.Translation(p) @ Matrix.Scale(scale, 4) @ Matrix.Rotation(angle, 4, "X")
            @ Matrix.Translation(-center))


def actors(t, samples):
    s = t.scene
    s.frame_set(1)
    dg = bpy.context.evaluated_depsgraph_get()
    sheet = bpy.data.scenes.new("UV · cast")
    for i, (name, root, omit) in enumerate(pieces(s)):
        mat = stamp(name, i) @ root.matrix_world.inverted()
        for ob in surfaces(root, omit):
            data = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
            out = bpy.data.objects.new(ob.name, data)
            out.matrix_world = mat @ ob.matrix_world
            sheet.collection.objects.link(out)
            out.visible_shadow = False
    bpy.context.window.scene = sheet
    sheet.world = bpy.data.worlds.new("Warm bounce")
    sheet.world.color = (0.225, 0.147, 0.224)
    sheet.render.engine = "CYCLES"
    sheet.view_settings.view_transform = "Khronos PBR Neutral"
    sheet.render.resolution_x = sheet.render.resolution_y = 2048
    sheet.render.film_transparent = True
    sheet.render.image_settings.color_mode = "RGBA"
    bake_settings(sheet, samples)
    cam = bpy.data.cameras.new("Atlas")
    cam.type, cam.ortho_scale = "ORTHO", 8
    sheet.camera = bpy.data.objects.new(cam.name, cam)
    sheet.collection.objects.link(sheet.camera)
    sheet.camera.location = (0, 0, 12)
    for name, pos, watt, radius, tint in [
        ("Softbox", (-5, 5, 9), 1350, 7, (1, 0.77, 0.56)),
        ("Window", (6, -1, 8), 1080, 5, (0.6, 0.71, 1)),
        ("Rim", (1, 6, 0.6), 470, 4, (1, 0.47, 0.24)),
    ]:
        lamp = bpy.data.lights.new(name, "AREA")
        lamp.energy, lamp.size, lamp.color = watt, radius, tint
        obj = bpy.data.objects.new(name, lamp)
        obj.location = pos
        obj.rotation_euler = (-obj.location).to_track_quat("-Z", "Y").to_euler()
        sheet.collection.objects.link(obj)
    sheet.render.filepath = str(WORK / "cast.png")
    bpy.ops.render.render(write_still=True)


def floor(t, samples):
    s = t.scene
    s.frame_set(1)
    bake_settings(s, samples)
    r = s.render
    r.image_settings.color_mode = "RGB"
    r.resolution_x, r.resolution_y = (2000, 924) if t.wide else (924, 2000)
    for obj in (*parts(s).values(), one(s, "Robot")):
        for ob in [obj, *obj.children_recursive]:
            ob.hide_render = True
    r.filepath = str(WORK / (t.layout + "-room.png"))
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    assert Path(bpy.data.filepath) == TABLE
    args = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
    samples = int(args[0]) if args else 112
    WORK.mkdir(parents=True, exist_ok=True)
    views = list(bpy.data.scenes)
    if "floor" not in args:
        bpy.context.window.scene = min(views, key=lambda s: s.render.resolution_x)
        actors(Table(bpy.context.scene), samples)
    if "cast" not in args:
        for scene in views:
            bpy.context.window.scene = scene
            floor(Table(scene), samples)
