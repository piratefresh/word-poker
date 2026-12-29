"""Two embedded atlases. The static pass uses each camera's view. Both rigs share the cast."""
from pathlib import Path
import sys
from mathutils import Matrix, Vector
import bpy

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from tureen import WORK, TABLE, Table
from build import bake_settings

# Camera pitch in each part's own coordinates. The spoon has a shorter handle on its side.
STAMPS = {
    "Captain": 0.044, "Raft": -0.445, "Buoy": -0.31, "Egg": -0.316,
    "FirstS": -0.273, "O": -0.265, "Grin": 0, "Signal": 0.305,
    "Spoon": -0.27, "WideSpoon": -0.24, "Wave": 0.06,
}
# Static garnish that gives way to a large control. Crop from the original 2000 px pass.
# (left, top, width, height) in phone points, followed by the atlas origin in texels.
INSETS = {
    "portrait": [(10, 469, 84, 80, 24, 1570), (245, 396, 118, 154, 282, 1570)],
    "landscape": [(701, 153, 50, 42, 622, 1570)],
}


def configure(scene, samples):
    bake_settings(scene, samples)
    scene.cycles.use_denoising = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.resolution_percentage = 100
    scene.render.use_persistent_data = True


def actors(scene):
    return {o["Actor"]: o for o in scene.objects if "Actor" in o}


def geometry(root, parent=Matrix.Identity(4)):
    """One surface per rigid part. Stop at joints, including those inside an assembly."""
    if root.type in ("MESH", "CURVE"):
        yield root, parent
    for o in root.children:
        if not o.get("Actor"):
            yield from geometry(o, parent @ o.matrix_local)


def evaluated(ob):
    return ob.evaluated_get(bpy.context.evaluated_depsgraph_get())


def stamp(name, root):
    i = list(STAMPS).index(name)
    orient = Matrix.Rotation(STAMPS[name], 4, "X")
    pts = []
    for ob, xf in geometry(root):
        obj = evaluated(ob)
        m = obj.to_mesh()
        pts.extend(orient @ xf @ p.co for p in m.vertices)
        obj.to_mesh_clear()
    lo = Vector(map(min, zip(*pts)))
    hi = Vector(map(max, zip(*pts)))
    scale = 1.84 / max((hi - lo).xy)
    slot = Vector((2*(i % 4) - 3, 3 - 2*(i // 4), 0))
    return (Matrix.Translation(slot) @ Matrix.Scale(scale, 4)
            @ Matrix.Translation(-(hi + lo)/2) @ orient)


def cast(views, samples):
    sheet = bpy.data.scenes.new("Cast")
    for scene in views:
        bpy.context.window.scene = scene
        scene.frame_set(219)
        for part, root in actors(scene).items():
            wide = scene.render.resolution_x > scene.render.resolution_y
            if wide and part != "Spoon":
                continue
            name = "WideSpoon" if wide else part
            if name not in STAMPS:
                continue
            placement = stamp(name, root)
            for ob, xf in geometry(root):
                data = bpy.data.meshes.new_from_object(evaluated(ob))
                item = bpy.data.objects.new(ob.name, data)
                item.matrix_world = placement @ xf
                sheet.collection.objects.link(item)
                item.visible_shadow = False
    bpy.context.window.scene = sheet
    sheet.world = bpy.data.worlds.new("Supper")
    sheet.world.color = (0.25, 0.16, 0.12)
    sheet.render.engine = "CYCLES"
    sheet.view_settings.view_transform = "Khronos PBR Neutral"
    sheet.render.resolution_x = sheet.render.resolution_y = 2048
    sheet.render.film_transparent = True
    sheet.render.image_settings.color_mode = "RGBA"
    configure(sheet, samples)
    cam = bpy.data.cameras.new("Ingredients")
    cam.type, cam.ortho_scale = "ORTHO", 8
    sheet.camera = bpy.data.objects.new(cam.name, cam)
    sheet.collection.objects.link(sheet.camera)
    sheet.camera.location = (0, 0, 18)
    for name, point, power, radius, tint in [
        ("Key", (-5, 4, 9), 1130, 5, (1, 0.77, 0.54)),
        ("Fill", (6, -1, 8), 875, 5, (0.64, 0.78, 1)),
        ("Bounce", (1, 6, 1.1), 390, 4, (1, 0.48, 0.23)),
    ]:
        lamp = bpy.data.lights.new(name, "AREA")
        lamp.energy, lamp.size, lamp.color = power, radius, tint
        obj = bpy.data.objects.new(name, lamp)
        obj.location = point
        obj.rotation_euler = (-obj.location).to_track_quat("-Z", "Y").to_euler()
        sheet.collection.objects.link(obj)
    sheet.render.filepath = str(WORK / "ingredients.png")
    bpy.ops.render.render(write_still=True)


def room(t, samples):
    s = t.scene
    s.frame_set(1)
    configure(s, samples)
    r = s.render
    r.image_settings.color_mode = "RGB"
    r.resolution_x, r.resolution_y = (2000, 924) if t.wide else (924, 2000)
    for o in actors(s).values():
        for child in o.children_recursive:
            child.hide_render = True
    for extra in (False, True):
        for o in s.objects:
            if o.get("Extra"):
                for child in [o, *o.children_recursive]:
                    child.hide_render = not extra
        if extra:
            # Render only the relevant rows, including padding for the denoiser.
            rects = INSETS[t.layout]
            r.use_border = True
            r.border_min_y = max(0, 1 - max(y+h+35 for _, y, _, h, *_ in rects)/t.h)
            r.border_max_y = min(1, 1 - min(y-35 for _, y, *_ in rects)/t.h)
        r.filepath = str(WORK / (t.layout + ("-extra.png" if extra else "-room.png")))
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    assert Path(bpy.data.filepath) == TABLE
    args = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
    samples = int(args[0]) if args else 96
    views = list(bpy.data.scenes)
    WORK.mkdir(parents=True, exist_ok=True)
    if "room" not in args:
        cast(views, samples)
    if "cast" not in args:
        for scene in views:
            bpy.context.window.scene = scene
            room(Table(scene), samples)
