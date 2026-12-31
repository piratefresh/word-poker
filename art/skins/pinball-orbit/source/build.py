"""Assemble the two camera rigs. Run paint.mjs before this Blender script."""

from math import cos, radians, sin, tau
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Vector

sys.dont_write_bytecode = True
SRC = Path(__file__).resolve().parent
HERE = SRC.parent
WORK = HERE.parents[2] / ".tmp/pinball-orbit"
sys.path[:0] = [str(SRC), str(HERE.parent / "regular/source")]

from machine import BAND, DEPTH, PIVOT, RADIUS, SLOPE, POST, movable_parts, plinth, railing

# The authored Blender timeline also serves as the source of the GLB clips.
FPS = 60
WIN = 151
CLIPS = {
    "Hand": (1, 73),
    "Kick": (85, 105),
    "Win": (WIN, WIN + 84),
    "Layout": (241, 242),
    "Flick": (251, 286),
    "Orbit": (301, 346),
    "Bump": (351, 377),
    "Bet": (391, 431),
    "Raise": (441, 493),
    "AllIn": (501, 637),
    "Solar": (681, 703),
    "Ice": (711, 733),
}


def material(name):
    mat = bpy.data.materials.new(name)
    if mat.node_tree is None:
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    node, link = nt.nodes.new, nt.links.new
    color = node("ShaderNodeVertexColor")
    color.layer_name = "Light"
    color.location = (-510, -50)
    emission = node("ShaderNodeEmission")
    emission.location = (-62, 100)
    out = node("ShaderNodeOutputMaterial")
    out.location = (370, 100)
    if name == "Glass":
        clear = node("ShaderNodeBsdfTransparent")
        clear.location = (-70, -80)
        mix = node("ShaderNodeMixShader")
        mix.location = (136, 86)
        link(color.outputs[0], emission.inputs[0])
        link(color.outputs[1], mix.inputs[0])
        link(clear.outputs[0], mix.inputs[1])
        link(emission.outputs[0], mix.inputs[2])
        link(mix.outputs[0], out.inputs[0])
        mat.surface_render_method = "BLENDED"
        mat.use_transparency_overlap = True
    else:
        path = WORK / (name.lower() + ".jpg")
        pic = node("ShaderNodeTexImage")
        pic.image = bpy.data.images.load(str(path))
        pic.image.pack()
        pic.image.filepath = "//" + path.name
        pic.image.name = name
        pic.location = (-680, 300)
        mult = node("ShaderNodeMixRGB")
        mult.location = (-317, 158)
        mult.inputs[0].default_value = 1
        mult.blend_type = "MULTIPLY"
        link(pic.outputs[0], mult.inputs[1])
        link(color.outputs[0], mult.inputs[2])
        link(mult.outputs[0], emission.inputs[0])
        link(emission.outputs[0], out.inputs[0])


def keys(ob, path, values, start=1):
    for frame, v in values:
        if path == "z":
            ob.rotation_euler.z = radians(v)
            ob.keyframe_insert(data_path="rotation_euler", index=2, frame=start + frame)
        else:
            if path == "location":
                v = Vector(v) * 0.01
            if path == "scale" and isinstance(v, (float, int)):
                v = (v, v, v)
            setattr(ob, path, v)
            ob.keyframe_insert(data_path=path, frame=start + frame)


def morph(ob, label, parts, delta, stops):
    # The lit glass slides through the dark enamel surface. No material
    # animation, extra textures or render passes are needed in the GLB.
    if not ob.data.shape_keys:
        ob.shape_key_add(name="Basis", from_mix=False)
    shape = ob.shape_key_add(name=label, from_mix=False)
    for j, r in enumerate(parts):
        for i in r:
            shape.data[i].co.z += 0.01 * delta * (1 - j * 0.05)
    keys(shape, "value", stops)


def glow_shape(ob, label, first, last):
    """Grow a set of lenses from the hub. Vertices are shared across the cameras."""
    if not ob.data.shape_keys:
        ob.shape_key_add(name="Basis", from_mix=False)
    lit = ob.shape_key_add(name=label, from_mix=False)
    for i in range(first, last):
        lit.data[i].co = ob.data.vertices[i].co
        for other in ob.data.shape_keys.key_blocks:
            if other != lit:
                other.data[i].co.xy = (0, 0)
        ob.data.vertices[i].co.xy = (0, 0)
    return lit


def wire_post(ob, asset, name):
    mesh, halo, foot, cap, lamp = asset
    if mesh.shape_keys:
        return
    spill = glow_shape(ob, "Halo", halo, foot)
    lens = glow_shape(ob, "Lens", lamp, len(mesh.vertices))
    spring = ob.shape_key_add(name="Spring", from_mix=False)
    for i in range(cap, lamp):
        spring.data[i].co.z -= 0.029
    hits = [CLIPS[name][0] + 1, WIN + (20 if name == "Solar" else 48)]
    if name == "Solar":
        hits.extend([CLIPS["Raise"][0] + 18, CLIPS["AllIn"][0] + 28, CLIPS["AllIn"][0] + 102])
    else:
        hits.append(CLIPS["AllIn"][0] + 79)
    for hit in hits:
        keys(spill, "value", [(-1, 0), (3, 0.82), (6, 1), (12, 0.68), (18, 0)], hit)
        keys(lens, "value", [(-1, 0), (2, 1), (7, 1), (11, 0.64), (16, 0)], hit)
        keys(spring, "value", [(-1, 0), (2, 1), (5, 0), (8, 0.34), (12, 0)], hit)


# Each contact is local to a socket. Only the space between sockets stretches on a
# tablet. The ball, its shadow and the point of contact keep the same physical scale.
def sockets(wide):
    return (
        ((110, 142, 1.1), (210, 165, 1.08), (634, 165, 1.08))
        if wide
        else ((48, 353, 0.75), (37, 273, 0.84), (353, 273, 0.84))
    )


def bank(wide, charged, cradle):
    """A bank shot hits the amber bumper, then the star. The power shot also
    rides the high orbit, kicks off the far side and returns through the scoops."""
    lane, solar, ice = sockets(wide)
    k = lane[2]
    contact = RADIUS + POST * solar[2] / k

    def polar(radius, degrees):
        a = radians(degrees)
        return Vector((radius * cos(a), radius * sin(a), 0))

    def rail(f, x, y, z=0):
        # Compensate for parallax as the ball drops through a covered section.
        v = Vector((0, -(RADIUS + 0.25 + z) * sin(SLOPE) * DEPTH, z))
        return (f, v, 0, (x, y))

    def chute(f, post, z):
        return (f, Vector((0, -z * sin(SLOPE) * DEPTH, z)), 0, post)

    at = 28 if charged else 18
    if wide:
        arcs = [(at, polar(contact, 171 if charged else 211), 2.2, solar)]
    else:
        # The short wire around the outer skirt feeds the pop from below.
        arcs = [
            (at - 8, polar(51, -37), 1.2),
            (at - 6, polar(51, -7), 0),
            (at - 4, polar(51, 31), 0),
            (at - 3, polar(51.5, 70), 0),
            (at, polar(contact, -66 if charged else -69), 0, solar),
        ]
    arcs.append(
        (
            at + 7,
            polar(BAND + RADIUS, (10 if charged else -48) if wide else (102 if charged else 64)),
            1.4,
        )
    )

    if charged:
        if wide:
            # The head of the cabinet has a shallow covered channel behind the dealer.
            arcs += [
                rail(40, 179, 87),
                rail(44, 181, 48),
                rail(46, 188, 27),
                rail(48, 205, 12),
                rail(50, 228, 8.25),
                rail(56, 344, 8.25),
                rail(58, 378, 8.25, -26),
                rail(62, 466, 8.25, -26),
                rail(64, 498, 8.25),
                rail(69, 599, 8.25),
                rail(71, 636, 8.45),
                rail(72, 648, 15),
                rail(73, 653, 36),
                rail(76, 654, 92),
                (79, polar(contact, 38), 0, ice),
                (85, Vector((-67, 0, 0)), 0.8, (769, 157)),
            ]
        else:
            # The portrait orbit curves up both side rails, above the letter row.
            arcs += [
                rail(40, 16, 294),
                rail(43, 13, 257),
                rail(45, 18, 234),
                rail(47, 28, 220),
                rail(49, 43, 211),
                rail(51, 64, 208),
                rail(71, 326, 208),
                rail(73, 347, 211),
                rail(75, 362, 220),
                rail(77, 372, 235),
                (79, polar(contact, 21), 0.4, ice),
                rail(82, 378, 292),
                rail(85, 354, 309),
            ]
        # Drop through the right scoop, travel below the deck, kick out on the
        # left. Keep the ball attached to its shadow, including through the floor.
        arcs += [
            chute(90, ice, 2),
            chute(93, ice, -28),
            chute(99, solar, -28),
            chute(102, solar, 3),
            (109, polar(BAND + RADIUS, -48 if wide else 64), 1.1),
        ]
    t = 109 if charged else 25
    if not wide:
        arcs += [(t + 2, polar(51, 31), 0), (t + 4, polar(51, 2), 0), (t + 7, polar(51, -36), 0)]
    arcs += [
        (t + 13, cradle(30), 3.9 if wide else 1.8),
        (t + 21, cradle(33), 5.8),
        (t + 26, cradle(35), 1.2),
    ]
    return arcs


def shot(arm, path, runner, name, wide):
    """Release from the moving blade. Each free arc ends on a physical contact."""
    start, _ = CLIPS[name]

    def cradle(x, angle=-24):
        # The rubber tapers toward the tip. The ball sits tangent to it.
        y = 13.47 - 0.069 * x + RADIUS
        return Vector(PIVOT) + Matrix.Rotation(radians(angle), 3, "Z") @ Vector((x, y, 0))

    def skirt(x):
        return Vector((x, -(((BAND + RADIUS) ** 2 - x * x) ** 0.5), 0))

    if name == "Flick":
        stops = [(0, 0), (2, -2), (5, 16), (6, 15), (12, 2), (16, -1), (20, 0)]
        arcs = [(16, cradle(32), 8), (24, cradle(34), 3), (30, cradle(35), 0.87)]
    elif name == "Bet":
        stops = [(0, 0), (3, -2.5), (6, 27), (8, 24), (14, 1), (17, -1.3), (22, 0)]
        arcs = [
            (13, skirt(-4), 1.2),
            (23, cradle(29), 1.7),
            (33, cradle(32), 5.8),
            (39, cradle(35), 1.3),
        ]
    elif name == "Raise":
        stops = [(0, 0), (3, -2.5), (7, 32), (9, 31), (15, 1), (19, -1.6), (23, 0)]
        arcs = bank(wide, False, cradle)
    elif name == "AllIn":
        stops = [
            (0, 0),
            (6, -3),
            (10, -3.5),
            (13, -3),
            (17, 36),
            (19, 31),
            (25, 4),
            (29, -2),
            (35, 0),
        ]
        arcs = bank(wide, True, cradle)
        if wide:
            keys(path, "scale", [(0, 1), (42, 1), (49, 0.69), (75, 0.69), (79, 1)], start)
    else:
        stops = [(0, 0), (4, -3), (8, 43), (10, 41), (16, 5), (19, -2), (24, 0)]
        arcs = [
            (15, skirt(9), 1.9),
            (31, cradle(30), 11),
            (43, cradle(33), 7.5),
            (50, cradle(35), 1.8),
        ]
    keys(arm, "z", stops, start)
    # Follow the actual moving surface up to release, avoiding a floating
    # start. After launch there is constant acceleration between contacts.
    samples = []
    first = max(stops, key=lambda pair: pair[1])[0]
    for f in range(first + 1):
        for (i, a), (j, b) in zip(stops, stops[1:]):
            if f <= j:
                samples.append((f, cradle(35, -24 + a + (b - a) * (f - i) / (j - i))))
                break
    home = sockets(wide)[0]
    anchor = Vector((home[0], -home[1] * DEPTH, 0))
    anchors = [(0, anchor), (first, anchor)]
    for end, b, lift, *station in arcs:
        x, y = (station[0] if station else home)[:2]
        anchors.append((end, Vector((x, -y * DEPTH, 0))))
        from_frame, a = samples[-1]
        for f in range(from_frame + 1, end + 1):
            u = (f - from_frame) / (end - from_frame)
            p = a.lerp(b, u)
            p.y += lift * 4 * u * (1 - u)
            samples.append((f, p))
    keys(path, "location", samples, start)
    keys(runner, "location", anchors, start)
    return samples


def build(scene, wide, parts):
    bpy.context.window.scene = scene
    scene.name = "Landscape" if wide else "Portrait"
    tag = "Wide" if wide else "Tall"
    w, h = (844, 390) if wide else (390, 844)
    scene.render.resolution_x = w * 2
    scene.render.resolution_y = h * 2
    scene.render.resolution_percentage = 100
    scene.render.fps = FPS
    scene["clips"] = CLIPS
    scene.render.engine = "BLENDER_EEVEE"
    scene.view_settings.view_transform = "Standard"
    scene.frame_start, scene.frame_end = 1, CLIPS["Ice"][1]
    for f, label in [
        (1, "Deal"),
        (25, "Flop"),
        (49, "Turn"),
        (73, "River"),
        (85, "Check"),
        (WIN, "Win"),
        (WIN + 15, "Contact"),
        (WIN + 84, "Hold"),
        (242, "Wager slider"),
        (251, "Call"),
        (301, "Planet"),
        (351, "Star tap"),
        (391, "Bet"),
        (441, "Raise"),
        (459, "Solar bank"),
        (466, "Ricochet"),
        (501, "All in"),
        (529, "Solar pop"),
        (536, "High orbit"),
        (580, "Ice pop"),
        (591, "Scoop"),
        (603, "Kick out"),
        (681, "Solar bumper tap"),
        (711, "Ice bumper tap"),
    ]:
        scene.timeline_markers.new(label, frame=f)

    def put(name, data=None, parent=None, pos=(0, 0, 0), k=1, angle=0):
        ob = bpy.data.objects.new(tag + name, parts[data] if isinstance(data, str) else data)
        scene.collection.objects.link(ob)
        ob.parent = parent
        ob.location = Vector(pos) * 0.01
        ob.scale = (k, k, k)
        ob.rotation_euler.z = radians(angle)
        if ob.type == "EMPTY":
            ob.empty_display_size = 0.04
        return ob

    cam = bpy.data.cameras.new(tag + " lens")
    cam.type = "ORTHO"
    cam.ortho_scale = max(w, h) * 0.01
    cam.clip_end = 60
    cam.clip_start = 0.1
    scene.camera = put(
        "Camera", cam, pos=(w / 2, -h / 2 * DEPTH - 1100 * sin(SLOPE), 1100 * cos(SLOPE))
    )
    scene.camera.rotation_euler.x = SLOPE
    trim, circuit, sets, glass, halos = railing(w, h, wide)
    put("Field", trim)
    chase = put("Circuit", circuit)
    spill = put("Diffuser", glass)
    # The footprint of each light swells from its own socket and spends
    # only a moment at full strength before the next bank takes over.
    before = [v.co.copy() for v in glass.vertices]
    for bank in halos:
        for row in bank:
            for v in row:
                glass.vertices[v].co = before[row.start].lerp(before[v], 0.004)
    spill.shape_key_add(name="Basis", from_mix=False)
    for i, bank in enumerate(sets):
        t = WIN + 14 + 6 * i
        caps = [
            (0, 0),
            (t - 1, 0),
            (t + 4, 1),
            (t + 9, 0.91),
            (t + 14, 0.835),
            (WIN + 84, 0.835),
            (WIN + 85, 0),
        ]
        glow = [
            (0, 0),
            (t, 0),
            (t + 5, 1),
            (t + 11, 0.72),
            (t + 19, 0.5),
            (WIN + 84, 0.5),
            (WIN + 85, 0),
        ]
        # A short wake follows the ball through the high orbit. Only a win
        # powers every bank and leaves the lights on.
        wake = (17, 28, 39, 51, 62, 73)
        if i < len(wake):
            t = CLIPS["AllIn"][0] - 1 + wake[i]
            caps += [(t, 0), (t + 5, 1), (t + 9, 0.88), (t + 14, 0)]
            glow += [(t, 0), (t + 6, 0.91), (t + 12, 0.55), (t + 19, 0)]
        morph(chase, f"Rail {i + 1}", bank, 2.9, caps)
        light = spill.shape_key_add(name=f"Glow {i + 1}", from_mix=False)
        for j, row in enumerate(halos[i]):
            for v in row:
                light.data[v].co = before[v]
        keys(light, "value", glow)

    def mount(name, loc, park=None):
        x, y, k = loc
        ob = put(name, pos=(x, -y * DEPTH, 0), k=k)
        if park:
            a, b, c = park
            keys(
                ob,
                "location",
                [
                    (0, (x, -y * DEPTH, 0)),
                    (240, (x, -y * DEPTH, 0)),
                    (241, (a, -b * DEPTH, 0)),
                    (242, (x, -y * DEPTH, 0)),
                ],
            )
            keys(ob, "scale", [(0, k), (240, k), (241, c), (242, k)])
        return ob

    home, solar, ice = sockets(wide)
    for name, anchor in [("Solar", solar), ("Ice", ice)]:
        x, y, k = anchor
        post = put(name, parts[name][0], pos=(x, -y * DEPTH, 0), k=k)
        wire_post(post, parts[name], name)

    left = mount("Lane", home)
    lock = put("Lock", "Lock", left)
    # Flop: three lane targets light in order, then go dark.
    if not lock.data.shape_keys:
        for i in range(3):
            j = len(lock.data.vertices) - 12 + 4 * i
            t = 5 * i
            morph(
                lock,
                f"Target {i + 1}",
                [range(j, j + 4)],
                1.1,
                [(0, 0), (t, 0), (t + 2, 1), (t + 8, 1), (t + 11, 0)],
            )
    put("LeftShadow", "LeftShadow", left)
    # River: the five-point star advances a single detent and settles.
    detent = put("Detent", parent=left)
    keys(detent, "z", [(0, 0), (48, 0), (52, -6), (59, 67), (62, 78), (66, 70), (71, 72)])
    keys(
        detent,
        "location",
        [(t, (0, 0, z)) for t, z in [(0, 0), (48, 0), (52, -2), (58, 3.25), (63, -0.85), (68, 0)]],
    )
    spring = put("Spring", parent=detent)
    keys(
        spring,
        "location",
        [(f, (0, 0, z)) for f, z in [(0, 0), (3, -2.8), (7, 3.5), (13, -1.2), (19, 0.55), (26, 0)]],
        351,
    )
    keys(spring, "z", [(0, 0), (3, -5), (10, 20), (16, -6), (21, 2), (26, 0)], 351)
    star = put("Star", "Star", spring)
    keys(
        star, "z", [(0, 0), (14, 0), (22, 46), (28, 79), (36, 70), (46, 72), (84, 72), (85, 0)], WIN
    )
    keys(
        star,
        "location",
        [
            (f, (0, 0, z))
            for f, z in [(0, 0), (14, 0), (16, -2.4), (20, 5), (26, -1), (31, 0.5), (39, 0)]
        ],
        WIN,
    )
    ring_mesh, edge = parts["Crown"]
    crown = put("Crown", ring_mesh, left)
    if not ring_mesh.shape_keys:
        for i in range(edge):
            ring_mesh.vertices[i].co.z -= 0.12
        rays = glow_shape(crown, "Rays", edge, len(ring_mesh.vertices))
        keys(rays, "value", [(0, 0), (14, 0), (18, 0.91), (22, 1.08), (40, 0)], WIN)
        morph(
            crown,
            "Jackpot",
            [range(edge)],
            12,
            [(0, 0), (WIN + 13, 0), (WIN + 15, 1), (WIN + 83, 1), (WIN + 84, 0)],
        )
    flash = put("Flash", "Flash", left)
    keys(
        flash,
        "scale",
        [(0, 0.0001), (14, 0.0001), (18, 0.8), (22, 0.95), (30, 0.7), (84, 0.7), (85, 0.0001)],
        WIN,
    )
    leftArm = put("Left", parent=left, pos=PIVOT, angle=-24)
    turn = put("Flip", parent=leftArm)
    flipper = put("LeftPaddle", "Paddle", turn)
    put("LeftShade", "Shade", turn)
    runner = mount("Runner", home)
    path = put("Launch", parent=runner)
    put("Ball", "Silver", path, (0, 0, RADIUS + 0.25))
    put("BallShadow", "BallShadow", path)
    for name in ("Win", "Flick", "Bet", "Raise", "AllIn"):
        samples = shot(turn, path, runner, name, wide)
        if name not in ("Bet", "Raise", "AllIn"):
            continue
        start = CLIPS[name][0]
        charged = name == "AllIn"
        contacts = {"Bet": [(13, 0.52)], "Raise": [(25, 0.8)], "AllIn": [(35, 1), (109, 0.65)]}
        for impact, power in contacts[name]:
            keys(
                star,
                "location",
                [
                    (impact + f, (0, 0, z * power))
                    for f, z in [(-1, 0), (1, -2.7), (5, 4.5), (10, -1.3), (15, 0.4), (19, 0)]
                ],
                start,
            )
            keys(
                star,
                "z",
                [
                    (impact + f, a * power)
                    for f, a in [(-1, 0), (2, -8), (8, 21), (13, -4), (19, 0)]
                ],
                start,
            )
            keys(
                flash,
                "scale",
                [
                    (impact - 1, 0.0001),
                    (impact + 3, 0.93 * power),
                    (impact + 9, 0.61 * power),
                    (impact + 16, 0.0001),
                ],
                start,
            )
        if charged:
            # Reuse the warm spill under the chrome as it charges. Keeping it
            # below the ball leaves the bright specular reflection readable.
            keys(
                flash,
                "location",
                [(0, (0, 0, 0))]
                + [(f, (v.x, v.y, -10)) for f, v in samples[1:18]]
                + [(18, (0, 0, 0))],
                start,
            )
            keys(
                flash,
                "scale",
                [(0, 0.0001), (6, 0.4), (13, 0.62), (16, 0.34), (17, 0.0001)],
                start,
            )
    if not parts["Paddle"].shape_keys:
        for i in range(3):
            t = i * 24
            morph(
                flipper,
                ["Flop", "Turn", "River"][i],
                [range(-18 + i * 6, -12 + i * 6)],
                0.92,
                [(0, 0), (t, 0), (t + 6, 1), (t + 10, 0.86), (72, 0.86)],
            )

    right = mount(
        "Orrery",
        (712, 94, 1.235) if wide else (341, 354, 0.86),
        (676, 91, 0.784) if wide else (349, 327, 0.56),
    )
    put("Plinth", plinth(wide), right)
    put("RightShadow", "RightShadow", right)
    swivel = put("Lift", parent=right, pos=(0, 0, 31))
    keys(
        swivel,
        "location",
        [(f, (0, 0, z)) for f, z in [(0, 31), (20, 31), (32, 37), (50, 30.2), (60, 31)]],
        WIN,
    )
    keys(swivel, "z", [(0, 0), (17, 0), (29, 11), (55, -2), (68, 0)], WIN)
    # Turn: one axle carries both the enameled ring and its orbiting moons.
    axle = put("Bank", parent=swivel)
    keys(
        axle,
        "rotation_euler",
        [
            (t, (radians(a), 0, radians(b)))
            for t, a, b in [
                (0, 0, 0),
                (24, 0, 0),
                (28, -3, -2),
                (35, 14, 13),
                (39, 11, 10),
                (44, -2, -2),
                (48, 0, 0),
            ]
        ],
    )
    put("Saturn", "Globe", axle)
    ring = put("Tilt", parent=axle)
    ring.rotation_euler = (radians(-45), radians(-11), radians(15))
    street = put("Advance", parent=ring)
    keys(
        street,
        "z",
        [
            (t + i, a + v)
            for t, a in [(0, 0), (24, 60), (48, 120)]
            for i, v in [(0, 0), (3, 2), (8, 22), (13, 49), (18, 58), (24, 60)]
        ],
    )
    orbit = put("Spin", parent=street)
    keys(
        orbit,
        "z",
        [
            (0, 0),
            (15, 0),
            (21, 19),
            (31, 116),
            (45, 266),
            (56, 328),
            (66, 356),
            (73, 360),
            (84, 360),
        ],
        WIN,
    )
    moons = put("Moons", "Moons", orbit)
    keys(moons, "z", [(0, 0), (4, 18), (15, 167), (26, 303), (35, 352), (42, 360), (45, 360)], 301)

    rest = mount(
        "Return",
        (769, 157, 1.19) if wide else (356, 434, 0.82),
        (702, 137, 0.836) if wide else (359, 379, 0.534),
    )
    rest.rotation_euler.z = radians(204 if not wide else 199)
    kick = put("Kick", parent=rest)
    keys(kick, "z", [(0, 0), (3, -16), (5, -15), (12, 1.5), (17, 0), (20, 0)], 85)
    rightArm = put("Answer", parent=kick)
    keys(
        rightArm,
        "z",
        [
            (0, 0),
            (6, 0),
            (10, -27 if wide else -42),
            (12, -25 if wide else -40),
            (18, -5),
            (21, 2),
            (25, 0),
        ],
        WIN,
    )
    # The far-side rebound comes off the right bat in landscape and the
    # planet's rubber collar in portrait.
    keys(
        rightArm if wide else swivel,
        "z",
        [(83, 0), (86, -9), (90, 3), (95, -1.4), (101, 0)],
        CLIPS["AllIn"][0],
    )
    put("RightPaddle", "Paddle", rightArm)
    put("RightShade", "Shade", rightArm)

    scene.frame_set(1)


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
for surface in ("Playfield", "Enamel", "Glass"):
    material(surface)
parts = movable_parts()
portrait = bpy.context.scene
build(portrait, False, parts)
build(bpy.data.scenes.new("Landscape"), True, parts)
for act in bpy.data.actions:
    for layer in act.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for curve in bag.fcurves:
                    for key in curve.keyframe_points:
                        key.interpolation = "LINEAR"
bpy.context.window.scene = portrait
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == "VIEW_3D":
            space = area.spaces.active
            space.overlay.show_overlays = False
            space.region_3d.view_perspective = "CAMERA"
            space.region_3d.view_camera_zoom = 7
            space.shading.type = "MATERIAL"
bpy.ops.wm.save_as_mainfile(filepath=str(HERE / "pinball-orbit.blend"), compress=True)
print("MODEL", sum(len(m.loop_triangles) for m in bpy.data.meshes), "unique triangles")
