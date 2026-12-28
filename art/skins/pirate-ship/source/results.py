"""Reframe the ship for the full scrollable hand results. Read the game .blend, write a separate prop study."""
from pathlib import Path
import json
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True
from build import Table, WORK, HERE, bake_settings, find, one
from ocean import arm_pose, group, mesh_object, paint_material, replace_parts, sample


def frame(t, bounds):
    """A longer lens keeps the edges of the paper close to parallel under the cards."""
    s = t.scene
    t.h = bounds["header"] + bounds["scroll"]
    s.render.resolution_y = 2 * t.h
    distance = 170 if t.wide else 190
    t.f = distance * 49
    camera = s.camera
    camera.data.lens = t.f * camera.data.sensor_height / t.h
    y = -(t.h * .5 - (226 if t.wide else 373)) / 44
    camera.location = Vector((0, y, 0)) + t.rot @ Vector((0, 0, distance))
    camera.data.clip_end = 250
    bpy.context.view_layer.update()
    t.eye = camera.matrix_world.translation

    deck = one(s, "Deck")
    t.place(deck, t.w / 2, 45)
    for name in ("Low handrail", "Dark gunwale"):
        one(s,name).scale.y *= .44
    for post in find(s,"End post"):
        post.location.x *= 1.2
    for name in ("Deck plank", "Gaps"):
        for part in find(s, name):
            part.scale.y *= 1.55
            part.location.y *= 1.55
    sea = one(s, "Evening tide")
    sea.animation_data_clear()
    sea.data.shape_keys.animation_data_clear()
    sea.location = t.point(t.w / 2, 9, -1.82)
    # Keep the pinned heading calm and legible over the wake.
    water = sea.active_material.copy()
    water.node_tree.nodes.get("Emission").inputs["Strength"].default_value = .79
    sea.active_material = water
    bpy.context.view_layer.update()
    shade(t, bounds["board"]["y"] + bounds["board"]["height"])


def shade(t, bottom):
    # Cool the exposed wood below the paper to keep the small summary readable.
    start, end = [t.point(t.w/2,y,-.16).y for y in (bottom-54,bottom+6)]
    materials = {}
    for name in ("Deck plank","Gaps","Deck nail","Wood grain"):
        for item in find(t.scene,name):
            original = item.active_material
            if original not in materials:
                m = materials[original] = original.copy()
                nodes, link = m.node_tree.nodes, m.node_tree.links.new
                xyz = nodes.new("ShaderNodeSeparateXYZ")
                link(nodes.new("ShaderNodeNewGeometry").outputs["Position"], xyz.inputs[0])
                fade = nodes.new("ShaderNodeMapRange")
                for i, value in enumerate([start,end,.24,.946],1):
                    fade.inputs[i].default_value = value
                link(xyz.outputs["Y"],fade.inputs[0])
                dark = nodes.new("ShaderNodeEmission")
                dark.inputs[0].default_value = (.014,.009,.009,1)
                blend = nodes.new("ShaderNodeMixShader")
                link(fade.outputs[0],blend.inputs[0])
                link(nodes.get("Principled BSDF").outputs[0],blend.inputs[1])
                link(dark.outputs[0],blend.inputs[2])
                link(blend.outputs[0],nodes.get("Material Output").inputs["Surface"])
            item.active_material = materials[original]


def route(t, points, thickness):
    # Use the original printed copper. Lay it in the negative space around the words.
    s = t.scene
    strokes = find(s, "Painted route")
    keys = list(map(Vector, points))
    path = [sample(keys, i / 500) for i in range(501)]
    distances = np.cumsum([0] + [(b-a).length for a,b in zip(path, path[1:])])
    count = min(len(strokes), round(distances[-1] / 13))
    length = distances[-1] / count
    def at(d):
        return sample(keys, float(np.interp(d, distances, np.linspace(0, 1, len(path)))))
    for i, dash in enumerate(strokes):
        if i >= count:
            bpy.data.objects.remove(dash, do_unlink=True)
            continue
        a, b = at(length*i), at(length*(i+.61))
        vec = (b-a).normalized()
        edge = Vector((-vec.y, vec.x)) * (thickness/2)
        inverse = dash.matrix_world.inverted()
        for v, p in zip(dash.data.vertices, [a+edge,b+edge,b-edge,a-edge]):
            v.co = inverse @ t.point(*p, .034)


def chart(t, bounds):
    s, wide = t.scene, t.wide
    board = bounds["board"]
    mid = board["y"] + board["height"]/2
    chart = one(s, "Chart")
    t.place(chart, t.w/2, mid - (4 if wide else 6), angle=.002 if wide else -.003)
    chart.scale = (1.49, 1.345, 1) if wide else (1.10, 1.141, 1)
    # Leave a thin parchment edge above and below the two central cards.
    one(s, "Dyed chart").scale.y *= 1.029 if wide else 1.012
    one(s, "Ink keyline").scale.y *= 1.029 if wide else 1.012
    bpy.context.view_layer.update()
    if wide:
        rose = (187, 343, .53)
        trail = [(115,133),(159,121),(188,90),(224,94),(243,135),(276,151)]
        x = (276,151,.66)
    else:
        rose = (63, 490, .50)
        trail = [(331,190),(344,215),(326,241),(277,251),(228,264),(208,294),
                 (207,366),(220,401),(272,411),(309,419),(327,446)]
        x = (327,446,.70)
    t.place(one(s,"Wind rose"), *rose)
    t.place(one(s,"Buried treasure"), *x)
    route(t,trail,2.8)


def castings(t):
    s = t.scene
    if t.wide:
        chest = (87, 129, .618, .15)
        lamp = (741, 120, .93, -.26)
        scope = (663, 149, .86, .25)
        balls = [(766,153),(740,151),(755,135)]
    else:
        chest = (59, 148, .638, .16)
        lamp = (327, 139, .937, -.26)
        scope = (331, 191, .625, .31)
        balls = [(337,161),(314,164),(324,151)]
    t.place(one(s,"Coffer"), *chest)
    t.place(one(s,"Brass lantern"), *lamp)
    t.place(one(s,"Spyglass"), *scope)
    for coin, p in zip([o for o in find(s, "Doubloon") if not o.parent],
                        [(127,154),(139,150),(134,156)]):
        t.place(coin, *p, size=.15)
    bpy.context.view_layer.update()
    for ball, p in zip(sorted(find(s,"Cannonball"),key=lambda ob:ob.name),balls):
        t.place(ball,*p)
    # The paper catches a little more of the skylight than at the betting table.
    one(s, "Edge · backlight").data.energy *= .72
    for subject,power,tint in [("Coffer",82,(1,.58,.19)),("Brass lantern",58,(1,.54,.19))]:
        light = bpy.data.lights.new(subject + " · warm fill", "POINT")
        light.energy, light.color, light.shadow_soft_size = power,tint,.75
        ob = bpy.data.objects.new(light.name,light)
        s.collection.objects.link(ob)
        ob.location = one(s,subject).location + Vector((.45 if subject=="Coffer" else -.45,-.91,2.18))


def visitors(t):
    # These are the same sculpted arms as the win. They hold the lower corners of the paper
    # while the player reads. The entire paper scrolls together, clear of the fixed header.
    parts = replace_parts(t.scene, "06")
    if t.wide:
        poses = [
            [(-75,295),(-37,295),(-8,310),(20,346),(55,372),(94,368),(107,346),(90,337),(82,349),(91,353)],
            [(925,266),(879,279),(837,309),(815,345),(788,370),(753,366),(741,343),(755,328),(768,337),(762,347),(755,343)],
        ]
    else:
        poses = [
            [(-69,543),(-32,553),(-4,579),(16,624),(39,649),(68,647),(78,624),(63,611),(52,622),(60,630),(66,624)],
            [(445,428),(415,443),(392,478),(380,536),(361,577),(333,591),(315,573),(325,556),(337,563),(333,571),(327,567)],
        ]
    for side, path in zip([-1,1], poses):
        knots = [t.point(x,y,.19+.54*(1-i/(len(path)-1))) for i,(x,y) in enumerate(path)]
        verts, colors, faces = arm_pose(t, knots, 1, side)
        # The final 5 foam strips of arm_pose belong to the sea, behind this close-up.
        n = len(verts) - 5*30
        ob = mesh_object("Port curl" if side<0 else "Starboard curl", parts,
                         verts[:n], [f for f in faces if max(f) < n])
        ob.data.materials.append(paint_material("Kraken · plum and apricot"))
        pigments = ob.data.color_attributes.new(name="Pigment",type="FLOAT_COLOR",domain="POINT")
        pigments.data.foreach_set("color",np.array(colors[:n],dtype=np.float32).ravel())
        for f in (1,40):
            ob.hide_render = ob.hide_viewport = f == 1
            ob.keyframe_insert("hide_render",frame=f)
            ob.keyframe_insert("hide_viewport",frame=f)


def silhouettes(t, filename):
    """Project every solid triangle at each pose for the UI clearance checks."""
    s = t.scene
    dg = bpy.context.evaluated_depsgraph_get()
    parts = []
    for prefix in ("04","05","06"):
        parts.extend(group(s,prefix).objects)
    parts.extend(one(s,"Buried treasure").children_recursive)
    parts.extend(one(s,"Wind rose").children_recursive)
    parts.extend(find(s,"Painted route"))
    faces = []
    for ob in parts:
        if ob.type not in ("MESH","CURVE") or ob.hide_render: continue
        obj = ob.evaluated_get(dg)
        mesh = obj.to_mesh()
        points = [[round(x*2, 2) for x in t.screen(obj.matrix_world@v.co)] for v in mesh.vertices]
        faces.extend([points[i] for i in tri.vertices] for tri in mesh.loop_triangles)
        obj.to_mesh_clear()
    filename.write_text(json.dumps(faces, separators=(",",":")))


def main():
    assert Path(bpy.data.filepath).name == "pirate-ship.blend"
    args = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
    pct, samples = map(int, args[:2] or [100,64])
    preview = pct < 100
    bpy.context.preferences.filepaths.save_version = 0
    for s in list(bpy.data.scenes):
        bpy.context.window.scene = s
        s.frame_set(40)
        t = Table(s)
        bounds = json.loads((WORK/"results-win"/(t.layout+"-geometry.json")).read_text())
        frame(t,bounds)
        chart(t,bounds)
        castings(t)
        visitors(t)
        s.name = t.layout.title() + "  |  Hand results"
        s.timeline_markers.clear()
        s.timeline_markers.new("Closed",frame=1)
        s.timeline_markers.new("WIND",frame=40)
        s.frame_end = 40
        bake_settings(s,samples)
        s.render.resolution_percentage = pct
        s.render.use_persistent_data = True
        for frame_no, label in [(40,"win"),(1,"loss")]:
            if preview and label == "loss" and "both" not in args: continue
            s.frame_set(frame_no)
            silhouettes(t,WORK/("results-"+label)/(t.layout+"-props.json"))
            s.render.filepath = str(WORK/("results-"+label)/(t.layout+("-draft.png" if preview else "-deck.png")))
            bpy.ops.render.render(write_still=True)
        s.frame_set(40)
        s.render.filepath = "//renders/results-" + t.layout + "-"
    if not preview:
        bpy.context.window.scene = min(bpy.data.scenes, key=lambda s:s.render.resolution_x)
        bpy.ops.wm.save_as_mainfile(filepath=str(HERE/"pirate-results.blend"),compress=True,relative_remap=False)

if __name__ == "__main__":
    main()
