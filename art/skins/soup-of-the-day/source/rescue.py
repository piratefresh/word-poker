"""Spoon rescue, timed at 60 frames per second. Keep both hand and layout seekable.

Element / role          Frames     Relationship
Captain, lead           117–168    Winds up, jumps and hoists the signal.
Raft, flag and arm      117–178    Carry the pose and absorb the landing.
S, O, S                 121–158    Answer the signal in three overlapping hops.
Spoon                   133–160    Flicks as the word finishes.
O and life ring, lead   144–181    Same flight. Change material when edge-on.
Egg and face            165–208    Duck into the soup, pop back up inside the ring.
Spray and glints        174–219    Follow the catch. Leave the smiling egg readable.

Camera, kitchen, seats, ordinary pasta and glaze stay still to keep the pot easy to read.
Scrub the striped ring at frame 160 and the egg's landing at 205.
"""
from math import cos, pi, sin, tau
import bpy
from mathutils import Vector
from tureen import group, key, label, one, roots, children, remove_tree, mesh, material, orb


def unit(n):
    return min(1, max(0, n))


def ease(n):
    u = unit(n)
    return u*u*(3 - 2*u)


def bump(n):
    return sin(pi*unit(n))**2


def hop(n):
    t = unit(n)
    return 4*t*(1-t)


def tag(ob, name):
    ob["Actor"] = name
    return ob


def locate(t, root, placements):
    """Three still anchors under one animation. Nothing travels through the Raise controls."""
    for mode, (x, y, scale) in zip(("Play", "Raise", "Watch"), placements):
        root[mode] = [*t.point(x, y), scale]
    root.location = root["Play"][:3]
    root.scale = (root["Play"][3],)*3


def mount(t, obj, name, *poses):
    anchor = group(name + " • placement", obj.users_collection[0])
    locate(t, anchor, poses)
    obj.parent = anchor
    obj.scale = (1,)*3
    obj.location = (0,)*3
    return tag(obj, name)


def sail(t):
    s = t.scene
    boat = one(s, "Cracker raft")
    captain = tag(one(s, "Captain"), "Captain")
    flag = tag(one(s, "Pennant"), "Signal")
    arm = tag(one(s, "Wave"), "Wave")
    # Fold the study's static cracker offset into its children's matrices at export.
    play = (159, 181, 1.025) if t.wide else (330, 373, 0.646)
    raised = play if t.wide else (343, 353, 0.506)
    mount(t, boat, "Raft", play, raised, play)
    angle = -0.156 if t.wide else 0.102
    captain.rotation_euler.x = 0.49
    cap = children(captain, "Peaked cap")[0]
    emblem = children(cap, "Gold star")[0]
    emblem.data.materials[0] = material("Insignia", "dd7706", 0.16, 0.14)
    emblem.scale = (1.24,)*3
    for ob in captain.children_recursive:
        if label(ob) in ("Ink", "Cheek", "Mitten", "Blush", "Arm"):
            for poly in ob.data.polygons:
                poly.use_smooth = True
    for f in range(117, 220):
        air = hop((f-126)/29)
        dip = bump((f-117)/10)
        land = bump((f-154)/10)
        rise = ease((f-123)/18)
        settle = bump((f-162)/14)
        boat.location.z = 0.061 - 0.066*dip + 0.125*air - 0.065*land + 0.029*settle
        boat.rotation_euler = (0.036*air, -0.136*air + 0.051*land, angle + 0.118*air - 0.052*land)
        captain.location = (-0.03 + (0.16 if t.wide else -0.09)*air, -0.116 + 0.19*air, 0.547 + 1.14*air - 0.063*(dip+land))
        k = 1.074 + 0.054*air
        captain.scale = (k + 0.07*(dip+land), k - 0.108*(dip+land), k)
        captain.rotation_euler.z = -0.254*air + 0.08*land + 0.04*rise
        arm.rotation_euler.z = -0.36 + 1.42*rise + 0.57*sin((f-126)/4)*bump((f-125)/46)
        flag.location.z = 1.15 + 0.575*rise + 0.17*air
        flag.rotation_euler.z = -0.236 + 0.37*rise + 0.28*sin((f-127)/4)*bump((f-124)/53)
        for item in (boat, captain, arm, flag):
            key(item, f, "location", "rotation_euler", "scale")


def message(t):
    s = t.scene
    front, back = roots(s, "Macaroni · S")
    poses = [(125, 252, 0.94), (164, 245, 0.94), (204, 237, 0.94)] if t.wide else [
        (332, 434, 0.796), (330, 477, 0.83), (323, 519, 0.805)]
    raised = poses if t.wide else [(310, 383, 0.51), (334, 385, 0.51), (358, 382, 0.51)]
    watch = poses if t.wide else [(291, 429, 0.655), (321, 433, 0.65), (352, 427, 0.635)]
    for i, item in enumerate((front, one(s, "Macaroni · O"), back)):
        mount(t, item, ("FirstS", "O", "LastS")[i], poses[i], raised[i], watch[i])
        for o in item.children:
            if o.type == "CURVE":
                o.data.bevel_resolution = 3
            else:
                for poly in o.data.polygons:
                    poly.use_smooth = True
        start, duration = [(121, 24), (125, 24), (131, 21)][i]
        for f in range(117, 220):
            air = hop((f-start)/duration)
            after = bump((f-start-duration)/9)
            spin = (0.29, -0.35, 0.31)[i] * air
            side = (0.02, 0.12, 0.17) if t.wide else (-0.17, 0.19, -0.17)
            item.location = (side[i]*air, 0.11*air, 0.083 + (0.56, 0.624, 0.57)[i]*air - 0.056*after)
            item.rotation_euler = (0.06 + 0.48*air, -spin, (0.18, -0.07, 0.135)[i] + spin)
            key(item, f, "location", "rotation_euler")


def life(t):
    s = t.scene
    anchor = one(s, "Rescue")
    egg = tag(one(s, "Egg"), "Egg")
    ring = tag(one(s, "Rescue ring"), "Buoy")
    face = tag(children(one(s, "Yolk"), "Smile")[0], "Grin")
    for o in list(anchor.children):
        if label(o) in ("Glint", "Droplet"):
            remove_tree(o)
    anchor.rotation_euler = (0,)*3
    play = (665, 151, 0.831) if t.wide else (52.5, 436, 0.555)
    raised = (655, 155, 0.623) if t.wide else play
    locate(t, anchor, (play, raised, play))
    anchor["RaiseTurn"] = 1.025 if t.wide else 0.0
    bpy.context.view_layer.update()
    spoon = tag(one(s, "Dipping spoon"), "Spoon")
    spoon.parent = anchor
    p = t.point(*( (749, 124) if t.wide else (48, 347) ), 0.33)
    spoon.location = anchor.matrix_world.inverted() @ p
    spoon.scale = ((0.855 if t.wide else 0.665)/play[2],)*3
    spoon.rotation_euler.z = -1.13 if t.wide else 0.25
    stem = children(spoon, "Stem")[0]
    stem.scale.y = 0.7 if t.wide else 0.82
    for ob in children(spoon, "Bubble") + children(spoon, "Sparkle"):
        remove_tree(ob)
    pasta = one(s, "Macaroni · O").copy()
    pasta.name = "Spoonful"
    pasta.animation_data_clear()
    tag(pasta, "SpoonO")
    anchor.users_collection[0].objects.link(pasta)
    pasta.parent = anchor
    loop = children(one(s, "Macaroni · O"), "Loop")[0].copy()
    anchor.users_collection[0].objects.link(loop)
    loop.parent = pasta
    xy = spoon.location.copy()
    bowl = spoon.rotation_euler.z
    scale = spoon.scale.x
    for f in range(117, 220):
        t0 = unit((f-144)/33)
        fly = hop(t0)
        spin = ease((f-148)/23)
        kick = bump((f-138)/14)
        draw = bump((f-133)/7)
        release = bump((f-151)/10)
        spoon.rotation_euler.x = 0.159 + 0.104*draw - 0.43*kick + 0.13*release
        # Hinge at the rim. The bowl rises as the handle presses down.
        spoon.location = xy + Vector((0, 0, scale*(0.46*kick - 0.093*draw - 0.083*release)))
        start = spoon.matrix_basis @ Vector((0, -0.042, 0.138))
        if f == 144:
            takeoff = start
        impact = bump((f-176)/8)
        recovery = hop((f-181)/17)
        tossed = start if f < 144 else takeoff
        point = tossed.lerp(Vector((0, 0, 0.22)), t0)
        point.z += 1.45*fly - 0.205*impact + 0.29*recovery
        point.x += (0.12 if t.wide else -0.12)*fly
        # The pasta O rolls edge-on. Its opening and the rescue ring's opening coincide.
        tilt = pi*spin
        diameter = 0.357*scale + (1-0.357*scale)*ease((f-146)/29)
        for ob, visible, size in [(pasta, f < 160, 2.38), (ring, f >= 160, 1)]:
            ob.location = point
            ob.rotation_euler = (spoon.rotation_euler.x*(1-t0) + 0.066*t0 - 0.18*recovery,
                                 tilt, bowl*(1-t0) + 0.055*t0 + 0.29*fly - 0.16*recovery)
            ob.scale = ((diameter*size if visible else 0.0001),)*3
            key(ob, f, "location", "scale", "rotation_euler")
        down = bump((f-165)/21)
        spring = hop((f-180)/25)
        bob = bump((f-205)/11)
        end = ease((f-177)/11)
        egg.location = ((-0.31 if t.wide else 0.178)*spring,
                        (0.029 if t.wide else 0.142)*spring - 0.027*end,
                        0.131 + 0.097*end - 0.48*down + 1.42*spring - 0.098*bob)
        egg.rotation_euler = (0.106 + 0.237*spring, -0.123*down, 0.41 - 0.31*end - 0.33*spring)
        face.scale = (0.0001 + 0.9999*ease((f-177)/7),)*3
        key(spoon, f, "location", "rotation_euler")
        key(egg, f, "location", "rotation_euler")
        key(face, f, "scale")
    celebration(anchor)


def celebration(anchor):
    collection = anchor.users_collection[0]
    spray = tag(group("Soup splash", collection, anchor), "Splash")
    drops = tag(group("Falling peas", collection, anchor), "Drops")
    stars = tag(group("Rescue lights", collection, anchor), "Lights")
    yellow = material("Hot butter", "fff5ac", 0.05, 1.35)
    gold = material("Buttercup", "ffbe19", 0.16, 0.65)
    pea = material("Pea spray", "93bb29", 0.05, 0.17)
    for i in range(7):
        a = tau*i/7 + 0.21
        pts, faces = [], []
        height = (0.51, 0.76, 0.49, 0.61, 0.46, 0.54, 0.67)[i]
        # Short curved plumes break into drops, with room for the egg to clear the opening.
        r = (0.084, 0.101, 0.083, 0.076, 0.097, 0.084, 0.072)[i]
        reach = 1.45 if sin(a) > 0 else 1.184
        bead = orb(drops, "Pea drop", (cos(a)*1.08, sin(a)*reach, height*1.51), (r, r, 1.29*r), pea)
        bead.rotation_euler.x = -0.56*sin(a)
        if 0 < i < 3:
            orb(drops, "Dew", (0.802*cos(a+0.256), 1.33*sin(a), height*1.79), (0.058,)*3, yellow)
        for j, (z, r) in enumerate([(-0.23, 0.192), (0.07, 0.15), (0.42, 0.108),
                                     (0.66, 0.074), (0.83, 0.068), (0.92, 0.049), (0.97, 0.006)]):
            for k in range(9):
                b = tau*k/9
                d = 0.797 + z*z*0.296
                flare = 1 + 0.16*z if sin(a) > 0 else 0.93
                pts.append((cos(a)*d+cos(b)*r, sin(a)*d*flare+sin(b)*r, z*height))
                if j:
                    x, y = 9*j+k, 9*j+(k+1)%9
                    faces.append((x-9, y-9, y, x))
        jet = mesh(spray, "Crest", pts, faces, pea)
        jet.data.materials.append(yellow)
        for poly in jet.data.polygons:
            poly.use_smooth = True
            poly.material_index = int(poly.index%9 == 5 and poly.index > 20)
    for x, y, radius in [(-0.71, 0.58, 0.143), (0.74, 0.62, 0.112), (0.98, 0.16, 0.063),
                         (-0.96, 0.12, 0.065), (-0.37, 0.83, 0.064), (0.38, 0.84, 0.087)]:
        pts = [(x+cos(k*tau/8)*radius*r, y+sin(k*tau/8)*radius*r*1.34, 0.44)
               for k, r in enumerate([1, 0.24]*4)]
        mesh(stars, "Glint", pts, [tuple(range(8))], yellow)
    # A five-pointed biscuit star echoes the emblem on the captain's cap.
    points = [(cos(a)*r, 1.161+sin(a)*r, 0.47) for i in range(10)
              for a, r in [(pi/2+tau*i/10, 0.289 if i%2==0 else 0.154)]]
    points.append((0, 1.161, 0.638))
    star = mesh(stars, "Gold star", points, [(i,(i+1)%10,10) for i in range(10)], gold)
    star.data.materials.append(yellow)
    for poly in star.data.polygons:
        poly.material_index = int(poly.index in (0, 2, 6))
    for f in range(117, 220):
        # The crest folds back under the rim before the separated drops land.
        t = unit((f-173)/17)
        width = ease(t*3.6) * (1-ease((t-0.58)/0.42))
        spray.scale = (0.0001 + 0.9999*width,)*2 + (0.0001+hop(t),)
        flight = unit((f-176)/23)
        spread = (0.694 + 0.306*flight) * ease(flight*6) * (1-ease((flight-0.91)/0.09))
        drops.scale = (0.0001+spread,)*2 + (0.0001+hop(flight),)
        p = ease((f-194)/10)
        stars.scale = (0.0001 + 0.9999*p + 0.095*bump((f-200)/13),)*3
        stars.rotation_euler.z = -0.27*(1-p) + 0.055*bump((f-199)/20)
        key(spray, f, "scale")
        key(drops, f, "scale")
        key(stars, f, "scale", "rotation_euler")


def animate(t):
    t.scene.timeline_markers.clear()
    for f, name in [(1,"Deal"), (39,"Flop"), (78,"Turn"), (117,"River • captain signals"),
                    (144,"Spoon flick"), (160,"O becomes buoy"), (177,"Splash"),
                    (193,"All aboard"), (219,"Safe and sound")]:
        t.scene.timeline_markers.new(name, frame=f)
    sail(t)
    message(t)
    life(t)
