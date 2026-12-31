"""Pull up a chair. Modelled in the same room units as the angled table cameras."""

from math import cos, exp, pi, sin, tau
from random import Random

from mathutils import Vector

import motion
from mesh import WHITE, Mesh, fade_disc, map_uv, mix, occlude, shade, tint

# Swatches in the upper quarter of the walnut sheet, with room for mipmaps.
MASONRY = (8, 8, 624, 496)
SKY = (645, 6, 310, 500)
COALS = (967, 198, 498, 306)
TRIM = (1475, 4, 570, 128)
STONE = (1481, 266, 558, 237)
OAK = (283, 649, 1162, 110)


def beam(m, x, y, z, width, depth, height, light, atlas=OAK):
    """A planed front, bevel, top and end grain. Hidden back and bottom stay open."""
    front, back = y - depth / 2, y + depth / 2
    low, high = z - height / 2, z + height / 2
    b = min(height, depth) * 0.15
    rows = []
    for v, h, gain, uv in [
        (front, low, 0.42, 1), (front, high - b, 0.86, 0.03),
        (front + b, high, 1.55, 0), (back, high, 0.68, 0.85),
    ]:
        rows.append([m.vert((x + width * (u - 0.5), v, h), shade(light, gain), map_uv(atlas, u, uv))
                     for u in (0, 1)])
        if len(rows) > 1:
            m.join(rows[-2], rows[-1], False)
    for i in (0, 1):
        m.fan([row[i] for row in rows] + [
            m.vert((x + width * (i - 0.5), back, low), shade(light, 0.26), map_uv(atlas, i, 1)),
        ])


def chair(m, span, seat):
    # Firelight catches the rounded wooden posts closest to the hearth.
    for side in (-1, 1):
        warm = (seat == -1 and side == 1) or (seat == 0 and side == -1)
        key = "df813b" if warm else "b86d3c"
        with m.local((side * span / 2, 0, 0)):
            top = m.lathe([
                (0.086, -1.35, "29101b"), (0.095, 0.24, "542119"),
                (0.074, 0.68, "8b381c"), (0.089, 1.04, "612313"),
                (0.115, 1.14, "84371a"), (0.103, 1.22, "99421f"),
                (0.054, 1.274, key), (0.02, 1.29, "dc9559"),
            ], 8, 0.09)
            m.fan(top)
    # Each curved back uses a different third of the same wood grain.
    prev = None
    for j in range(11):
        u = j / 10
        grain = (seat + 1 + u) / 3
        a = (u - 0.5) * 2
        x, y = a * span / 2, 0.09 * (1 - a * a)
        z = 1.12 - 0.16 * a * a
        light = 0.76 - 0.51 * a**4
        row = [
            m.vert((x, y + v, z + h), shade(colour, light), map_uv(OAK, grain, t) if t is not None else None)
            for v, h, colour, t in [
                (0.09, -0.014, "743418", None), (-0.045, 0.025, "c6743b", None),
                (-0.08, 0.007, "914521", None), (-0.08, 0.007, "d5b6a1", 0),
                (-0.088, -0.305, "936757", 1), (-0.088, -0.305, "40121a", None),
                (-0.055, -0.34, "40121a", None),
            ]
        ]
        if prev:
            m.join(prev[:3], row[:3], False)
            m.join(prev[3:5], row[3:5], False)
            m.join(prev[5:], row[5:], False)
        prev = row
    beam(m, 0, 0, 0.13, span, 0.14, 0.12, "b08773")
    # Three spindles curve inwards below the top rail.
    for offset in (-0.28, 0, 0.28):
        with m.local((offset * span, 0.04, 0)):
            m.lathe([(0.05, 0.15, "542019"), (0.035, 0.39, "af5628"),
                     (0.065, 0.55, "813519"), (0.049, 0.82, "48161b")], 6, 0.045)


def seats(t):
    m = Mesh(t.name + " • wooden chairs", "Walnut")
    for side in (-1, 0, 1):
        x = side * (0.21 if t.wide else 0.308) * t.w
        y = t.edge + t.unit
        z = -t.unit * ((0.18 if side else 0.045) if t.wide else (0.1 if side else 0.17))
        distance = t.f + y * sin(t.angle) - (z + 0.6 * t.unit) * cos(t.angle)
        with m.local((x * distance / t.f, y, z), (0, 0, -side * 12), t.unit):
            chair(m, 1.76 if t.wide else 1.15, side)
    wood = m.finish()
    occlude(wood, radius=t.unit * 0.004)
    return wood


def rail(t):
    """Mitred walnut frame with an inset band along each of its three visible sides."""
    m = Mesh(t.name + " • rail", "Walnut")
    half, edge = t.half / t.unit, t.edge / t.unit
    with m.local(size=t.unit):
        for side in (-1, 0, 1):
            length = 12 if side else 2 * half
            panels = round(length / (2.55 if t.wide else 1.7))
            for i in range(panels):
                prev = None
                for j in range(3):
                    u = j / 2
                    a = (i + u) / panels
                    hot = exp(-((a - 0.42) / 0.19) ** 2) if not side else 0
                    light = (0.68 + hot * 0.26) * (1 if j == 1 else 0.73)
                    row = []
                    for d, z, c, v in [
                        (-0.033, -0.035, "220e18", None), (-0.033, 0.041, "88431f", None),
                        (-0.008, 0.069, "ef9a4f", None), (-0.008, 0.069, WHITE, 1),
                        (0.19, 0.075, WHITE, 0), (0.19, 0.075, "ca7532", None),
                        (0.25, 0.028, "7a311f", None), (0.25, -0.42, "230c15", None),
                    ]:
                        if side:
                            xy = (side * (half + d), edge + d - a * length)
                        else:
                            xy = ((2 * a - 1) * (half + d), edge + d)
                        uv = map_uv(TRIM, u, v) if v is not None else None
                        row.append(m.vert((*xy, z), shade(c, light), uv))
                    if prev:
                        m.join(prev[:3], row[:3], False)
                        m.join(prev[3:5], row[3:5], False)
                        m.join(prev[5:], row[5:], False)
                    prev = row
    return m.finish()


def arch(m, radius, y, top, base, atlas, light):
    rim = [(-radius, base), (radius, base)] + [
        (radius * cos(pi * i / 16), top + radius * sin(pi * i / 16)) for i in range(17)
    ]
    m.fan([m.vert((x, y, z), light, map_uv(atlas, 0.5 + x / (2 * radius),
                                           (top + radius - z) / (top + radius - base)))
           for x, z in rim])


def jamb(m, corners, depth, colour, bevel=0.086):
    # Each voussoir is a separate stone. Leave the mortar visible in the joints.
    cx, cz = (sum(a) / 4 for a in zip(*corners))
    prev = None
    for inset, y, k in [(0.97, 0.12, 0.29), (0.97, -depth + 0.09, 0.58), (1 - bevel * 2, -depth, 1)]:
        row = []
        for (x, z), (u, v) in zip(corners, [(0, 1), (1, 1), (1, 0), (0, 0)]):
            d = (x - cx) * inset, (z - cz) * inset
            lit = shade(colour, k * (1.25 - 0.57 * v))
            row.append(m.vert((cx + d[0], y, cz + d[1]), lit, map_uv(STONE, 0.05 + 0.9 * u, v)))
        if prev:
            m.join(prev, row)
        prev = row
    m.fan(prev)


def surround(m, radius, top, base, thick, hearth=False):
    rng = Random(9126)
    colour = "cc927a" if hearth else "877586"
    for i in range(9):
        corners = []
        for j, outer in [(i, False), (i + 1, False), (i + 1, True), (i, True)]:
            a = j * pi / 9
            r = radius + (thick if outer else 0)
            if i == 4:
                r += 0.08 if outer else -0.065
            corners.append((r * cos(a), top + r * sin(a)))
        jamb(m, corners, 0.38 if i == 4 else rng.uniform(0.23, 0.31),
             shade(colour, rng.uniform(0.64, 1.05)))
    for side in (-1, 1):
        for j in range(3):
            x = radius * side
            a = x + side * thick
            lo = base + j * (top - base) / 3
            hi = lo + (top - base) / 3
            jamb(m, [(x, lo), (a, lo), (a, hi), (x, hi)],
                 rng.uniform(0.26, 0.34), shade(colour, rng.uniform(0.73, 1.09)))


def window(m):
    arch(m, 1.09, 0.08, 0.44, -1.02, SKY, "dbecff")
    surround(m, 1.06, 0.44, -1.05, 0.29)
    beam(m, 0, -0.25, -1.09, 2.86, 0.56, 0.19, "997eaa")
    beam(m, 0, -0.08, 0.34, 2.16, 0.13, 0.082, "62516c")
    with m.local((0, -0.1, 0.25), (0, -90, 0)):
        beam(m, 0, 0, 0, 2.57, 0.14, 0.10, "59587d")
    # Pale blue light along the sill and on the two slender leaded bars.
    for x in (-0.58, 0.58):
        with m.local((x, -0.055, 0.16), (0, -90, 0)):
            beam(m, 0, 0, 0, 2.42, 0.06, 0.038, "524662")
    beam(m, 0, -0.32, -0.97, 2.74, 0.37, 0.045, "87a1eb", STONE)


def hearth(m):
    # Let the stone footing disappear behind the rail, below the level of the grate.
    arch(m, 1.09, 0.10, -0.15, -1.61, COALS, WHITE)
    surround(m, 1.04, -0.15, -1.58, 0.53, True)
    beam(m, 0, -0.22, -1.71, 3.65, 1.07, 0.32, "b56c55", STONE)
    beam(m, 0, -0.36, 1.46, 3.28, 0.93, 0.24, "bd774d")
    beam(m, 0, -0.40, 1.69, 3.44, 0.97, 0.18, "af7447", TRIM)
    for x in (-1.44, 1.44):
        beam(m, x, -0.26, 1.12, 0.32, 0.54, 0.63, "ba7457")
    for x, a in [(-0.29, 12), (0.33, -21)]:
        with m.local((x, -0.29, -1.14), (0, a, 0)):
            beam(m, 0, 0, 0, 1.18, 0.31, 0.21, "b0431b")
            beam(m, 0, -0.14, 0.09, 1.04, 0.04, 0.04, "ff9c23", STONE)
    for x in (-0.82, -0.63, 0.63, 0.82):
        beam(m, x, -0.54, -1.23, 0.073, 0.09, 0.79, "833019", STONE)


def flames(turn=0):
    # The fire is a group of tapered, twisted volumes. Morph the individual
    # tongues at different rates but keep their feet among the coals.
    m = Mesh("Fire")
    for j, (x, y, r, height) in enumerate([
        (-0.47, 0, 0.33, 0.83), (0.48, 0.09, 0.28, 1.11), (0.04, 0, 0.44, 1.47),
        (0.3, -0.19, 0.25, 0.73), (-0.18, -0.25, 0.28, 0.95),
    ]):
        prev = None
        phase = 2.42 * j + turn
        for u, width, colour in [
            (0, 0.76, "fa6614"), (0.22, 1, "fff0a3"), (0.47, 0.59, "ffad1e"),
            (0.74, 0.29, "ff6815"), (1, 0.018, "c73c17"),
        ]:
            cx = x + u * (sin(phase + u * 7.1) * 0.19 - x * 0.27)
            z = height * u * (1 + u * 0.23 * cos(phase))
            row = []
            for k in range(6):
                a = tau * k / 6 + 0.57 * u
                c = shade(colour, 0.88 - 0.22 * sin(a))
                row.append(m.vert((cx + cos(a) * r * width, y + sin(a) * r * width * 0.58, z), c))
            if prev:
                m.join(prev, row)
            prev = row
    return m


def light_fire(prop, parent, origin, size, assets):
    flame = prop("Fire", assets["flames"], parent, origin)
    flame.scale = (size,) * 3
    flame["clock"] = "Idle"
    if not flame.data.shape_keys:
        flame.shape_key_add(name="Base")
        for j in range(4):
            key = flame.shape_key_add(name=f"Flame{j}", from_mix=False)
            vertices = flames((j + 1) * tau / 5).points
            key.data.foreach_set("co", [v for pos in vertices for v in pos])
            for frame in range(1, motion.LAST + 1, 4):
                t = tau * (frame - 1) / (motion.LAST - 1)
                phase = 8 * t + 0.47 * sin(5 * t) + 0.36 * sin(11 * t)
                key.value = max(0, cos(phase - (j + 1) * tau / 5)) ** 2.6
                key.keyframe_insert(data_path="value", frame=frame)

    glow = prop("Firelight", assets["firelight"], parent, origin)

    def pulse(t):
        k = 1 + 0.11 * sin(t * 8) + 0.086 * sin(21 * t) + 0.05 * sin(15 * t)
        glow.scale = (size * k, size, size * k)

    motion.idle(glow, ["scale"], pulse)


def firelight():
    m = Mesh("Hearth bloom", "Glass")
    with m.local((0, -0.64, 0.42), (90, 0, 0)):
        fade_disc(m, 0, 0, 2.7, 2.34, 0, [
            (0, "ffcf55", 0.23), (0.21, "ff981b", 0.29), (0.40, "ff5411", 0.25),
            (0.66, "ed4312", 0.115), (1, "c53c19", 0),
        ], 16)
    return m.finish()


def alcove(m, side):
    # Oak shelves and backlit glass in the outer bays, well behind the chairs.
    rng = Random(7 + side)
    for z in (-0.88, 0.42):
        beam(m, 0, -0.16, z, 3.5, 0.72, 0.18, "926148")
        for x in [-1.4, -0.98, -0.51, 0.39, 0.85, 1.34]:
            colour = rng.choice(["346061", "80401a", "682021", "476237", "49262b"])
            h = rng.uniform(0.47, 0.92)
            r = rng.uniform(0.125, 0.198)
            with m.local((x * side, -0.17, z + 0.09)):
                cap = m.lathe([
                    (r, 0, "1e1118"), (r, h * 0.53, colour),
                    (0.062, h * 0.71, colour), (0.065, h * 0.91, "542426"),
                    (0.076, h, "b97937"),
                ], 6, 0.19)
                m.fan(cap)


def tavern(t, parent, prop, assets):
    m = Mesh(t.name + " • hearth and window", "Walnut")
    # Place openings along the rays between the three seats at the depth of
    # the masonry. Both cameras look down on the table from about 45 degrees.
    def on_wall(u, v):
        ray = t.point(u * t.w, v * t.h) - t.eye
        return (t.eye + ray * ((9.85 * t.unit - t.eye.y) / ray.y)) / t.unit

    fire = on_wall(0.395 if t.wide else 0.345, 0.066 if t.wide else 0.115)
    # The top of the arch continues past the frame. Leave wall below its sill.
    sky = on_wall(0.604 if t.wide else 0.653, 0.014 if t.wide else 0.066)
    hearth_size = 0.79 if t.wide else 0.64
    sky_size = 1.0 if t.wide else 0.76
    with m.local(size=t.unit):
        # Braced bays. Cooler light pools around the window, warm by the fire.
        bay = -fire.x * 2
        for i in range(-3, 3):
            left = i * bay
            prev = None
            for z in (-18, -2.8, -1, -0.39, 0.4, 1.14, 3, 10):
                row = []
                for j in range(7):
                    u, x = j / 6, left + j * bay / 6
                    d = exp(-((x - fire.x) / 1.47) ** 2 - ((z + 0.21) / 1.15) ** 2)
                    moon = exp(-((x - sky.x) / 1.6) ** 2 - ((fire.z + z - sky.z) / 1.1) ** 2)
                    colour = mix(mix("362336", "d75721", d), "536ba6", moon)
                    if abs(i + 0.5) > 1:
                        colour = mix(colour, "824424", sin(u * pi)**2 * exp(-z * z * 0.86))
                    c = shade(colour, 0.42 + 0.58 * sin(u * pi))
                    uv = map_uv(MASONRY, u, max(0, min(1, 0.5 - z / 4.9)))
                    row.append(m.vert((x, fire.y + 0.19, fire.z + z), c, uv))
                if prev:
                    m.join(prev, row, False)
                prev = row
        beams = len(m.colors)
        lintel = 2.88
        for side in (-1, 1):
            for i in (1, 2):
                with m.local((bay * i * side, fire.y, fire.z), (0, 90, 0)):
                    beam(m, 0, 0, 0, 9, 0.55, 0.32, "9b7179")
            with m.local((bay * 1.5 * side, fire.y - 0.14, fire.z), size=bay / 3.85):
                alcove(m, side)
            with m.local((side * (bay + 0.41), fire.y - 0.14, fire.z + lintel - 0.39), (0, -side * 44, 0)):
                beam(m, 0, 0, 0, 1.1, 0.38, 0.21, "876381")
        # Recess the centre stud behind the two stone surrounds.
        with m.local((0, fire.y + 0.04, fire.z), (0, 90, 0)):
            beam(m, 0, 0, 0, 10, 0.32, 0.28, "986a6c")
        for z in (-1.65, lintel):
            beam(m, 0, fire.y - 0.08, fire.z + z, bay * 6, 0.51, 0.18, "845776")
        for i in range(beams, len(m.colors)):
            p = Vector(m.points[i]) * (100 / t.unit)
            # Keep the shelves out of the light. Cool skylight and red bounce
            # on the backs of the beams give the room a second plane of depth.
            warm = exp(-((p - fire).length / 2.1) ** 2)
            cool = exp(-((p - sky).length / 1.6) ** 2)
            c = tint(m.colors[i], (0.18 + 0.34 * warm, 0.16 + 0.18 * cool, 0.28 + 0.6 * cool))
            m.colors[i] = (*c, 1)
        with m.local(fire, size=hearth_size):
            hearth(m)
        with m.local(sky, size=sky_size):
            window(m)
    pos = fire + Vector((0, -0.065, -1.16)) * hearth_size
    light_fire(prop, parent, pos * t.unit, hearth_size * t.unit, assets)
    room = m.finish()
    occlude(room, radius=t.unit * 0.005)
    return room
