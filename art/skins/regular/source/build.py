"""Generate regular.blend from the local patterns. Run in Blender with --factory-startup."""

import os
import subprocess
import sys
from math import cos, radians, sin, tau
from pathlib import Path

import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
SOURCE = Path(__file__).resolve().parent
HERE = SOURCE.parent
WORK = Path(os.environ.get("WORD_POKER_ART_WORK", HERE.parents[2] / ".tmp/regular"))
sys.path.insert(0, str(SOURCE))
import ale
import motion
import splash
import tankard
import tavern
from mesh import Mesh, fade_disc, shadow
from walnut import Table


def material(name, sheet=None, quality=2):
    mat = bpy.data.materials.new(name)
    if mat.node_tree is None:
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    node = nt.nodes.new
    link = nt.links.new
    color = node("ShaderNodeVertexColor")
    color.layer_name = "Light"
    color.location = (-560, -40)
    surface = node("ShaderNodeEmission")
    surface.location = (-95, 84)
    output = node("ShaderNodeOutputMaterial")
    output.location = (400, 90)
    if sheet:
        jpeg = WORK / (sheet + ".jpg")
        subprocess.run(
            [
                "ffmpeg",
                "-loglevel",
                "error",
                "-y",
                "-i",
                str(WORK / (sheet + ".png")),
                "-pix_fmt",
                "yuvj444p",
                "-q:v",
                str(quality),
                "-frames:v",
                "1",
                str(jpeg),
            ],
            check=True,
        )
        image = bpy.data.images.load(str(jpeg))
        image.pack()
        image.filepath = "//" + jpeg.name
        image.name = name
        pic = node("ShaderNodeTexImage")
        pic.location = (-680, 280)
        pic.image = image
        mult = node("ShaderNodeMixRGB")
        mult.location = (-310, 164)
        mult.inputs[0].default_value = 1
        mult.blend_type = "MULTIPLY"
        link(pic.outputs[0], mult.inputs[1])
        link(color.outputs[0], mult.inputs[2])
        link(mult.outputs[0], surface.inputs[0])
        link(surface.outputs[0], output.inputs[0])
    else:
        link(color.outputs[0], surface.inputs[0])
        clear = node("ShaderNodeBsdfTransparent")
        clear.location = (-92, -100)
        mix = node("ShaderNodeMixShader")
        mix.location = (170, 62)
        link(color.outputs[1], mix.inputs[0])
        link(clear.outputs[0], mix.inputs[1])
        link(surface.outputs[0], mix.inputs[2])
        link(mix.outputs[0], output.inputs[0])
        mat.surface_render_method = "BLENDED"
        mat.use_transparency_overlap = True


def contact():
    m = Mesh("Tankard shadow", "Glass")
    shadow(m, 0, 0, 48, 48, 0.86, 0.08)
    return m.finish()


def indirect():
    m = Mesh("Diffuse shadow", "Glass")
    fade_disc(
        m,
        12,
        -5,
        82,
        64,
        0.06,
        [(0, "180b18", 0.52), (0.36, "1a0d19", 0.40), (0.68, "28111c", 0.17), (1, "50231b", 0)],
    )
    return m.finish()


def print_ring():
    # Uneven wet edges in the felt nap. A broken key-side sheen avoids
    # a perfect outline. Every point sits inside the tankard's footprint.
    m = Mesh("Wet ring", "Glass")
    last = None
    for r, c, a in [
        (37, "17151c", 0),
        (39.7, "131319", 0.32),
        (40.2, "f5dc95", 0.19),
        (41.1, "ffebb8", 0),
    ]:
        row = []
        for i in range(60):
            t = tau * i / 60
            fade = max(
                0,
                min(1, 0.57 + 0.49 * cos(3 * t - 0.23) + 0.22 * sin(9 * t + 2.4) + 0.17 * sin(17 * t)),
            )
            light = 1 if r < 40 else 0.2 + 0.8 * max(0, cos(t - 0.8))
            radius = r + 0.4 * sin(8 * t) + 0.28 * sin(15 * t + 0.35)
            row.append(m.vert((radius * cos(t), radius * sin(t), 0.07), c, alpha=a * fade * light))
        if last:
            m.join(row, last)
        last = row
    return m.finish()


def library():
    functions = [
        tankard.body,
        ale.column,
        ale.surface,
        ale.foam,
        ale.pearls,
        ale.splash,
        ale.glints,
        ale.depth,
        ale.wave,
        ale.glimmer,
        splash.make,
        contact,
        indirect,
        print_ring,
    ]
    return {f.__name__: f() for f in functions} | {
        "flames": tavern.flames().finish(),
        "firelight": tavern.firelight(),
    }


def build(scene, wide, assets):
    scene.name = "Landscape" if wide else "Portrait"
    bpy.context.window.scene = scene
    t = Table(scene, wide)
    scene.render.fps = motion.FPS
    scene.frame_start = 1
    scene.frame_end = motion.REST + 2
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 3
    scene.cycles.transparent_max_bounces = 20
    scene.cycles.use_denoising = False
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.world = bpy.data.worlds.new(t.name + " • room")
    scene.world.color = (0.025, 0.008, 0.016)
    scene.render.film_transparent = False
    for phase, seconds in motion.STREETS.items():
        scene.timeline_markers.new(phase.title(), frame=round(seconds * motion.FPS) + 1)
    for frame, label in [
        (motion.START, "Win"),
        (motion.END, "Hold"),
        (motion.REST + 1, "Raise"),
        (motion.REST + 2, "Sit out"),
    ]:
        scene.timeline_markers.new(label, frame=frame)

    for frame, label in [
        (1, "Outside"),
        (19, "Over table"),
        (33, "Foam crest"),
        (41, "Droplets"),
        (52, "Spill"),
    ]:
        scene.timeline_markers.new(label, frame=frame)
    for i, seconds in enumerate(motion.HITS):
        if i:
            scene.timeline_markers.new(
                f"Sip {i} • clear", frame=1 + round((motion.SIPS[i - 1] + motion.SERVE) * motion.FPS)
            )
        scene.timeline_markers.new(
            "First hammer" if not i else f"Sip {i} • hammer", frame=round(seconds * motion.FPS) + 1
        )

    def prop(name, mesh=None, parent=None, xyz=(0, 0, 0), stage=None):
        data = assets[mesh] if isinstance(mesh, str) else mesh
        ob = bpy.data.objects.new(t.name + name, data)
        if parent is not None:
            parent.users_collection[0].objects.link(ob)
            ob.parent = parent
        else:
            collection = bpy.data.collections.get(t.name + " • " + stage)
            if collection is None:
                collection = bpy.data.collections.new(t.name + " • " + stage)
                scene.collection.children.link(collection)
            collection.objects.link(ob)
        ob.location = Vector(xyz) * 0.01
        if data is None:
            ob.empty_display_size = 0.06
        return ob

    # A parent can change layout without interfering with either animation clock.
    def spot(name, normal, sit=None):
        def pos(target):
            if target is None:
                return None
            x, y, k, *a = target
            return (*t.point(x, y, 6.12), a[0] if a else 0, k)

        root = prop(name, stage=name)
        motion.layout(root, pos(normal), pos(sit))
        return root

    deck = prop("Deck", stage="Room")
    motion.table_impulse(deck)
    room = prop("Furniture", parent=deck, stage="Room")
    prop("Tavern", tavern.tavern(t, room, prop, assets), room)
    prop("Seats", tavern.seats(t), room)
    prop("Rail", tavern.rail(t), room)
    prop("Walnut", t.boards(), room)
    prop("Felt", t.cloth(), room)
    dark = Mesh(t.name + " • grounding", "Glass")
    t.seam_shadow(dark)
    t.fringe(dark)
    t.daylight(dark)
    prop("Contact", dark.finish(), room)

    # Keep the optional studio jug clear of the seats and the nearer camera.
    jug = spot(
        "Jug",
        (85, 228, 0.66) if wide else (320, 478, 0.56),
        None if wide else (320, 430, 0.56),
    )
    jug.parent = deck
    foot = prop("Arrival", None, jug)
    shade = prop("Cast", None, jug)
    motion.condensation(prop("Ring", "print_ring", jug))
    motion.arrival(foot, wide)
    motion.arrival(shade, wide, "foot")
    motion.arrival(prop("Umbra", "indirect", jug), wide, "diffuse")
    toast = prop("Toast", None, foot)
    contact = prop("Shadow", "contact", shade)
    motion.toast(toast, contact)

    grip = prop("Tankard", "body", toast)
    grip.rotation_euler.z = radians(158 if wide else 149)
    amber = prop("Ale", "column", toast, (0, 0, tankard.FLOOR))
    pivot = prop("Level", None, toast)
    surface = prop("Surface", "surface", pivot)
    still = prop("Lace", None, surface)
    foam = prop("Head", "foam", still)
    beads = prop("Fizz", None, surface)
    bubbles = prop("Bubbles", "pearls", beads)
    prop("Occlusion", "depth", surface)
    ring = prop("Rings", "wave", surface)
    motion.ripples(ring)
    motion.drink(amber, pivot, surface, still, beads, wide)
    # Once detached, the spray travels independently of the bouncing jug.
    spray = prop("FoamBreak", "make", jug, (0, 0, tankard.FULL))
    splash.bind(spray)
    motion.foam_flecks(prop("Flecks", "splash", toast))
    motion.idle_foam(foam, bubbles)
    droplets = prop("Spray", "splash", toast)
    motion.mist(droplets)
    pool = prop("Glow", "glimmer", toast)
    motion.cheer(pool)
    stars = prop("Stars", "glints", toast)
    motion.glint(stars)
    # Open in the unoccupied table pose. The optional jug study begins at frame 73.
    scene.frame_set(1)


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
material("Enamel", "props", 2)
material("Walnut", "room", 3)
material("Glass")
data = library()
portrait = bpy.context.scene
build(portrait, False, data)
build(bpy.data.scenes.new("Landscape"), True, data)
bpy.context.window.scene = portrait
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == "VIEW_3D":
            space = area.spaces.active
            space.overlay.show_overlays = False
            space.region_3d.view_perspective = "CAMERA"
            space.region_3d.view_camera_zoom = 8
            space.shading.type = "MATERIAL"
bpy.ops.wm.save_as_mainfile(filepath=str(HERE / "regular.blend"), compress=True)
print("MODEL", sum(len(m.loop_triangles) for m in bpy.data.meshes), "triangles")
