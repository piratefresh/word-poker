"""Build the loose paper and two stamped coins for the offline Results controls.
Coordinates are in points on the illustration. The type and hit areas stay live in the viewer.
"""
from math import cos, sin, tau
from pathlib import Path
import random
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True
from build import HERE, WORK, bake_settings, color
from ocean import mesh_object

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.name = "Hand review"
layer = scene.collection
output = WORK / "after-hand"
output.mkdir(exist_ok=True, parents=True)
rng = random.Random(1337)


def material(name, tint, metal=0, rough=.65):
    m = bpy.data.materials.new(name)
    if not m.node_tree:
        m.use_nodes = True
    m.diffuse_color = color(tint)
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = m.diffuse_color
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Roughness"].default_value = rough
    return m


def point(x, y, z):
    return Vector((x, -y, z)) / 50


def shape(name, loops, surfaces, bevel=0):
    """A stack of contours, seen from above. Positive y runs down the page."""
    n = len(loops[0])
    faces = []
    for j in range(len(loops)-1):
        for i in range(n):
            a, b = j*n + i, j*n + (i+1)%n
            faces.append((a, a+n, b+n, b))
    top = len(loops)*n
    faces.append(tuple(reversed(range(top-n, top))))
    ob = mesh_object(name, layer, [point(*p) for contour in loops for p in contour], faces)
    for m in surfaces:
        ob.data.materials.append(m)
    for f in ob.data.polygons:
        f.material_index = min(f.index//n, len(surfaces)-1)
    if bevel:
        mod = ob.modifiers.new("Worn edge", "BEVEL")
        mod.width, mod.segments = bevel/50, 3
        ob.modifiers.new("Face normals", "WEIGHTED_NORMAL")
    return ob


def face(name, coords, z, mat, thickness=0, bevel=0):
    if sum(a*d-b*c for (a,b),(c,d) in zip(coords,coords[1:]+coords[:1])) < 0:
        coords = coords[::-1]
    levels = [z-thickness, z] if thickness else [z]
    return shape(name, [[(x,y,h) for x,y in coords] for h in levels], [mat], bevel)


def turn(name, cx, cy, radial, mats, count=48, bevel=0):
    return shape(name, [[(cx+r*cos(tau*i/count), cy+r*sin(tau*i/count), z)
                         for i in range(count)] for r,z in radial], mats, bevel)


def line(name, points, z, radius, mat):
    data = bpy.data.curves.new(name, "CURVE")
    data.dimensions = "3D"
    data.bevel_depth = radius / 50
    data.bevel_resolution = 2
    s = data.splines.new("POLY")
    s.points.add(len(points)-1)
    for q,(x,y) in zip(s.points, points):
        q.co = (*point(x,y,z), 1)
    ob = bpy.data.objects.new(name, data)
    layer.objects.link(ob)
    ob.data.materials.append(mat)


def group(name):
    global layer
    layer = bpy.data.collections.new(name)
    scene.collection.children.link(layer)


gold = material("Polished gold", "ffb73e", .44, .32)
lemon = material("Light on gold", "ffe68d", .36, .28)
brass = material("Old brass", "bf611d", .46, .36)
honey = material("Honey", "f68d25", .33, .44)
brown = material("Undercut", "793615", .27)
blue = material("Indigo", "133959", .12)
blue_edge = material("Blue steel", "366689", .52, .38)
silver = material("Pewter", "a0c1d2", .45, .33)
shadow = material("Gunmetal", "182237", .3, .48)


def paper():
    group("01   Letter")
    sheet = material("Cotton rag", "ffe1a3")
    # Mottled fibres and a warmer, more worn deckle. The middle stretches for a long note.
    nodes, link = sheet.node_tree.nodes, sheet.node_tree.links.new
    n = nodes.new("ShaderNodeTexNoise")
    n.inputs["Scale"].default_value = 9
    n.inputs["Detail"].default_value = 5
    n.inputs["Roughness"].default_value = .68
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = color("e3a45d")
    ramp.color_ramp.elements[1].color = color("fff5c9")
    ramp.color_ramp.elements[0].position = .16
    ramp.color_ramp.elements[1].position = .72
    link(n.outputs["Fac"], ramp.inputs[0])
    link(ramp.outputs[0], nodes["Principled BSDF"].inputs["Base Color"])
    fold = material("Fold", "e8ad5c")
    stain = material("Dipped edge", "cc7b36")
    edge = material("Singed edge", "733416")
    corners = [(6,10),(28,9),(34,11),(39,9),(152,9),(190,8),(266,9),(271,11),(280,10),
               (347,9),(360,14),(359,36),(357,41),(360,43),(361,105),(358,116),(361,118),
               (360,177),(342,195),(300,194),(286,191),(282,194),(140,194),(136,192),(127,194),
               (39,194),(28,192),(13,194),(8,185),(8,132),(12,126),(8,128),(9,72),(6,68),
               (11,58),(8,58)]
    def contour(scale, z, shift=0):
        return [(184+(x-184)*scale,101+(y-101)*scale+shift,z) for x,y in corners]
    shape("Parchment", [contour(1.008,-3.8,2), contour(1.008,-2,1),contour(1,-.5),
                         contour(.986,0)], [edge,stain,fold,sheet])
    face("Turned corner",[(342,176),(360,177),(342,195)], .75, fold,.6,.15)
    face("Under fold",[(337,173),(342,195),(360,177)], .22, stain)
    line("Pen line", [(18,48),(18,173),(29,184),(327,184),(349,163),(349,46),
                      (330,19),(36,19),(18,48)], .28,.47,stain)
    for x,y,dx in [(25,177,1),(338,25,-1)]:
        face("Fleuron", [(x-3*dx,y),(x,y-4*dx),(x+3*dx,y),(x,y+4*dx)],.55,stain)


def seal():
    group("02   Red wax and the coffer's star")
    red = material("Wax", "dc3023", .08,.36)
    dark = material("Wine", "8d1519", .05,.54)
    inside = material("Signet", "c5271e")
    scarlet = material("Vermilion", "ff5132", .07,.44)
    x,y = 32,27
    count = 48
    def loop(r, z, organic=0):
        circle = []
        for i in range(count):
            a = i*tau/count
            radius = r+organic*(cos(4*a) + .7*sin(7*a) + 1.3*cos(2*a))
            circle.append((x+radius*cos(a), y+radius*sin(a), z))
        return circle
    face("Tail A",[(18,35),(34,36),(27,62),(21,54),(11,57)],1, dark,.7)
    face("Tail B",[(29,39),(45,34),(49,57),(40,53),(34,62)],1.4, red,.7)
    shape("Poured wax", [loop(18,1.6,1),loop(19,4,1.2),loop(18,6,1.1),loop(15,6.7,.8),
                          loop(14,7.3),loop(12.5,7.3),loop(11.5,5.8)],
          [dark,red,red,scarlet,red,dark,inside], .24)
    star = []
    for i in range(16):
        a = i*tau/16-.19
        r = 10 if i%4==0 else (6.2 if i%2==0 else 3.5)
        star.append((x+r*cos(a),y+r*sin(a)))
    face("Compass seal",star,6.65,gold,.8,.21)
    turn("Stud",x,y,[(2.1,6.65),(1.5,7.65)], [brass,lemon],12)


def quill():
    group("03   Kingfisher quill")
    mid = material("Kingfisher", "108596")
    lit = material("Turquoise", "20c7c6")
    deep = material("Flight", "15516a")
    glint = material("Sunlit barb", "7ff0da")
    # The two vanes fold away from the shaft. Little cuts break the silhouette.
    face("Wing", [(314,40),(313,30),(317,23),(318,28),(319,20),(329,13),(333,13),
                  (332,16),(336,10),(350,6),(363,4),(356,9),(352,16),(343,18),(350,19),
                  (341,27),(335,28),(339,29),(330,37),(321,39),(325,40),(316,41)],5,deep,2,.35)
    face("Vane",[(314,39),(314,30),(317,24),(318,29),(320,20),(329,14),(328,19),(336,11),
                  (351,6),(362,4),(339,17),(326,28)],5.3,lit)
    face("Barb",[(322,33),(320,24),(324,19),(324,28),(332,22),(337,15),(346,10),
                 (342,15),(360,5),(341,17),(333,25)],5.6,mid)
    face("Tip", [(322,34),(342,19),(348,19),(334,24),(341,23),(336,26),(325,30)],5.6,mid)
    line("Gleam", [(326,21),(331,15),(337,12)],5.7,.6,glint)
    line("Rachis",[(306,52),(313,40),(327,26),(340,16),(355,8)],6.15,.83,lemon)
    face("Gilded nib",[(303,55),(304,48),(310,43),(313,46),(311,51)],6.8,gold,.9,.18)
    face("Ink",[(303,55),(307,49),(306,53)],7,blue)
    for x,y,r in [(299,57,1.5),(295,58,.8),(301,60,.6)]:
        turn("Ink drop",x,y,[(r,.31)], [blue],10)


def coin(cx, lit):
    group("05   Gold" if lit else "04   Blue steel")
    cy = 29
    outside,low,mid,high = (brown,brass,honey,lemon) if lit else (shadow,blue,blue_edge,silver)
    centre = material("Stamped face", "f79714" if lit else "113653", .12,.8)
    ob = turn("Planchet",cx,cy,[(23.3,-3),(24,-2),(24,3),(22,5),(20,5),(18,3.7),(17,4.2),(16.3,4.6)],
              [outside,low,mid,high,low,mid,high,centre],32,.25)
    for vertex in ob.data.vertices:
        vertex.co.y -= max(0,(3-vertex.co.z*50)*.52)/50
    nodes, link = centre.node_tree.nodes, centre.node_tree.links.new
    axis = nodes.new("ShaderNodeSeparateXYZ")
    link(nodes.new("ShaderNodeTexCoord").outputs["Generated"],axis.inputs[0])
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = color("de660a" if lit else "0b1e38")
    ramp.color_ramp.elements[1].color = color("ffdb45" if lit else "21527a")
    link(axis.outputs["Y"],ramp.inputs[0])
    link(ramp.outputs[0],nodes["Principled BSDF"].inputs["Base Color"])
    for i in range(28):
        a = i*tau/28
        def p(dx,dy):
            return (cx+dx*cos(a)-dy*sin(a), cy+dx*sin(a)+dy*cos(a))
        face("Knurl", [p(20.2,-.57),p(22.2,-.8),p(22.2,.8),p(20.2,.57)],5.19,mid,.19,.07)
        if i%14==0:
            face("Star", [p(13,-2.1),p(14.5,0),p(13,2.1),p(11.5,0)],5.05,low if lit else high,.43)


def light(name, pos, aim, power, size, tint):
    data = bpy.data.lights.new(name, "AREA")
    data.energy, data.shape, data.size, data.color = power,"DISK",size,tint
    ob = bpy.data.objects.new(name, data)
    layer.objects.link(ob)
    ob.location = point(*pos)
    ob.rotation_euler = (point(aim,65,0)-ob.location).to_track_quat("-Z","Y").to_euler()


def render():
    bpy.context.preferences.filepaths.save_version = 0
    scene.render.engine = "CYCLES"
    scene.render.film_transparent = True
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "Khronos PBR Neutral"
    scene.world = bpy.data.worlds.new("Soft fill")
    scene.world.color = (.42,.43,.54)
    group("06   Light and lenses")
    light("Window", (-60,-220,473), 164,1850,5.2,(1,.91,.77))
    light("Bounce", (464,85,351), 330,645,4,(.86,.95,1))
    light("Glint", (153,375,174), 181,345,2.6,(1,.6,.29))
    samples = int(sys.argv[sys.argv.index("--")+1]) if "--" in sys.argv else 64
    bake_settings(scene,samples)
    scene.render.resolution_percentage = 100
    scene.render.use_persistent_data = True
    scene.frame_end = 3
    shots = [("letter",0,368,202),("silver",380,60,60),("doubloon",450,60,60)]
    for number,(name,left,w,h) in enumerate(shots,1):
        lens = bpy.data.cameras.new(name)
        lens.type, lens.ortho_scale = "ORTHO", w/50
        cam = scene.camera = bpy.data.objects.new(name,lens)
        cam.location = point(left+w/2,h/2,122)
        layer.objects.link(cam)
        scene.timeline_markers.new(name,frame=number).camera = cam
        scene.frame_set(number)
        scene.render.resolution_x, scene.render.resolution_y = w*3, h*3
        scene.render.filepath = str(output/(name+".png"))
        bpy.ops.render.render(write_still=True)
    scene.frame_set(1)
    scene.render.resolution_x, scene.render.resolution_y = 1104,606
    scene.render.filepath = "//renders/letter-"
    if samples >= 48:
        bpy.ops.wm.save_as_mainfile(filepath=str(HERE/"pirate-letter.blend"), compress=True)


paper()
seal()
quill()
coin(410,False)
coin(480,True)
render()
