"""A tapered meniscus, a rising and falling head and a few flecks of foam."""

from math import atan2, cos, exp, hypot, log, pi, sin, tau
from random import Random

from mesh import WHITE, Mesh, fade_disc, lit, map_uv, mix, shade
from tankard import FLOOR, FULL, INNER, SIDES

HONEY = (5, 1541, 502, 502)
CREAM = (517, 1541, 502, 502)


def column():
    m = Mesh("Amber")
    m.lathe([(INNER - 0.11, 0, "b35406"), (INNER - 0.09, FULL - FLOOR, "ffaa0a")], SIDES, 0.3)
    m.disc(INNER - 0.1, 0, "ba5805", count=SIDES, down=True)
    return m.finish()


def surface():
    m = Mesh("Honey and meniscus")
    row0 = m.vert((0, 0, 0), WHITE, (256, 1792))
    prev = None
    for d, z in [(0.46, 0.02), (0.76, 0.12), (0.92, 0.16), (0.977, 0.5), (0.994, 1.38), (1.0, 1.45)]:
        row = []
        for i in range(SIDES):
            a = tau * i / SIDES
            x, y = cos(a) * d, sin(a) * d
            height = z + 0.21 * d * sin(6 * a) + 0.13 * d * cos(11 * a)
            c = shade(WHITE, 1 - 0.25 * max(0, y) - 0.15 * d**6)
            if d > 0.985:
                c = mix(c, "fff3b5", 0.59 + 0.38 * sin(a * 4))
            row.append(
                m.vert(
                    (x * (INNER - 0.04), y * (INNER - 0.04), height),
                    c,
                    map_uv(HONEY, 0.5 + x * 0.5, 0.5 - y * 0.5),
                )
            )
        if prev is None:
            m.fan(row, row0)
        else:
            m.join(row, prev)
        prev = row
    rng = Random(26)
    for _ in range(26):
        ang = rng.uniform(-3.05, -0.05)
        d = rng.uniform(0.26, 0.94) * INNER
        r = rng.uniform(0.25, 1.15)
        m.drop((cos(ang) * d, sin(ang) * d, 0.16), (r, r, r * 0.64), "ffca41", 0.86, 6, 3)
    return m.finish()


# Spherical lobes blended into a single foam crest. Its arc leaves amber
# visible in front of the taller, paler bubbles.
BLOBS = [
    (-25, 9, 12),
    (-17, 21, 16),
    (1, 24, 13),
    (20, 19, 14),
    (29, 5, 9),
    (-10, 9, 13),
    (8, 13, 9),
    (-27, -6, 8),
    (-23, -15, 5),
    (24, -4, 6),
    (-6, 0, 8),
    (9, 3, 6),
    (-18, 3, 8),
    (15, 14, 12),
    (-6, 30, 9),
    (19, -6, 4),
    (-15, -4, 5),
    (-2, -8, 4.6),
    (-11, -10, 3.8),
    (-18, -10, 5.3),
    (13, -2, 6),
]


def field(x, y):
    total = 0
    for a, b, r in BLOBS:
        d2 = (x - a) ** 2 + (y - b) ** 2
        h = (r * r - d2) / (r * 0.92)
        if h > -10:
            total += exp(0.51 * h)
    d = hypot(x, y)
    t = atan2(y, x)
    lip = 2.2 - (d - 36.75) ** 2 * 0.46 + sin(10 * t) + 0.46 * cos(19 * t)
    return 0.91 * log(total + exp(lip) + 0.00003)


def foam():
    m = Mesh("Foam")
    # The central patch and its edge are one heightfield. Adjacent mesh
    # normals form a soft roll where two different spherical lobes meet.
    n, steps = 96, 25

    def pt(x, y):
        z = field(x, y)
        norm = m.normal(field(x - 1, y) - field(x + 1, y), field(x, y - 1) - field(x, y + 1), 2)
        u, v = x / INNER, y / INNER
        warm = lit("fffffe", norm, 0.41, 10)
        col = mix("d78028", warm, min(1, max(0, (z + 0.2) / 2.45)))
        col = shade(col, 1 - 0.25 * (u * u + v * v) ** 3)
        return m.vert((x, y, z), col, map_uv(CREAM, 0.5 + 0.5 * u, 0.5 - 0.5 * v))

    origin = pt(0, 0)
    prev = None
    for j in range(1, steps + 1):
        r = (INNER - 0.17) * j / steps
        row = [pt(r * cos(tau * i / n), r * sin(tau * i / n)) for i in range(n)]
        if prev is None:
            m.fan(row, origin)
        else:
            for i in range(n):
                face = (row[i - 1], row[i], prev[i], prev[i - 1])
                if any(m.points[k][2] > -0.018 for k in face):
                    m.face(*face)
        prev = row
    rng = Random(62)
    for i in range(66):
        a = rng.uniform(-pi, 0.11)
        r = rng.uniform(30, 36.1)
        x, y = cos(a) * r, sin(a) * r
        size = rng.uniform(0.58, 2.49)
        z = max(0.1, field(x, y))
        m.drop((x, y, z), (size, size, 0.59 * size), "ffde97" if i % 4 == 0 else "fff2c1", 0.89, 7, 4)
    return m.finish()


def pearls():
    m = Mesh("Rising bubbles")
    for x, y, r in [
        (-6, -19, 1.44),
        (16, -9, 1.13),
        (20, -18, 1.63),
        (-21, -18, 1.31),
        (9, -24, 0.84),
        (-15, -13, 0.74),
        (16, -19, 0.67),
        (-10, -20, 0.74),
        (-8, -23, 0.71),
    ]:
        m.drop((x, y, 0), (r, r, r), "ffd36b", 0.85, 8, 5)
        m.drop(
            (x - 0.27 * r, y - 0.23 * r, r * 0.84), (0.47 * r, 0.28 * r, 0.2 * r), "ffffd7", 0.95, 6, 3
        )
    return m.finish()


def depth():
    # An occlusion gradient on the liquid just inside the barrel. It moves
    # with the fluid rather than tinting the outside of the wooden lip.
    m = Mesh("Lamplight falloff", "Glass")
    fade_disc(
        m,
        0,
        0,
        37.6,
        37.6,
        0.77,
        [
            (0, "361128", 0.07),
            (0.69, "461024", 0.11),
            (0.85, "471424", 0.22),
            (0.952, "3c0a19", 0.38),
            (1, "240619", 0.63),
        ],
        SIDES,
    )
    return m.finish()


def wave():
    m = Mesh("Concentric ripples", "Glass")
    for r in (16, 31):
        prev = None
        for i in range(57):
            a = tau * i / 56
            light = (1 + cos(a * 3 - 0.7)) * 0.19
            row = []
            for d, k in [(-2, 0), (-0.6, 1), (1, 0.46), (2, 0)]:
                row.append(
                    m.vert(
                        ((r + d) * cos(a), (r + d) * sin(a), 0.56),
                        "fff291" if d < 0 else "b7510a",
                        alpha=light * k,
                    )
                )
            if prev:
                m.join(prev, row, False)
            prev = row
    return m.finish()


def glimmer():
    m = Mesh("Honey glow", "Glass")
    fade_disc(
        m,
        0,
        0,
        37.3,
        37.3,
        0,
        [(0, "ffed6a", 0.77), (0.46, "ffbf30", 0.58), (0.84, "fa9121", 0.37), (1, "ff7921", 0.08)],
        56,
    )
    return m.finish()


def splash():
    m = Mesh("Droplets")
    for x, y, z, r in [
        (-15, 9, 7, 2.56),
        (-8, 1, 0, 1.79),
        (6, 5, 14, 3.09),
        (13, 7, 0, 1.49),
        (19, -4, 7, 2.08),
    ]:
        m.drop((x, y, z), (r, r, r * 1.15), "ffdc6b" if x > 0 else "fff3b9", 0.87, 10, 6)
    return m.finish()


def glints():
    m = Mesh("Toasting stars")
    for x, y, z, r in [
        (-30, 0, 11, 9.3),
        (11, 2, 26, 12.1),
        (33, -4, 2, 5.6),
        (-4, -6, 7, 5.7),
        (-15, 0, 25, 3.9),
    ]:
        row = []
        for i in range(8):
            a = i * tau / 8
            k = r * (0.25 if i % 2 else 1)
            row.append(
                m.vert(
                    (x + k * 0.78 * cos(a), y + 0.81 * k * sin(a), z + 0.67 * k * sin(a)),
                    "fffcca" if i % 2 else "ffc33d",
                )
            )
        for k, sign in enumerate([-1, 1]):
            m.fan(row, m.vert((x, y + sign * 1.7, z), "fffdec"), down=bool(k))
    return m.finish()
