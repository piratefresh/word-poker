"""Coopered tankard. One shared model for both orientations, including the inside."""

from math import cos, pi, sin, sqrt, tau
from random import Random

from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mesh import WHITE, Mesh, lit, map_uv, mix, shade

# In design points. The liquid and the foam can actually travel to the floor.
FLOOR = 9
INNER = 38
FULL = 91
STAVES = 16
SIDES = STAVES * 5
OAK = (1029, 1028, 1014, 502)
IRON = (3, 772, 2042, 248)


def highlight(a):
    return (
        0.92 * max(0, cos(a + 2.35)) ** 53
        + 0.8 * max(0, cos(a + 0.6)) ** 76
        + 0.73 * max(0, cos(a - 1.7)) ** 45
        + 0.28 * max(0, cos(a + 1.15)) ** 31
    )


def staves(m):
    # Each stave has its own contour. Deep gaps and two narrow planes on
    # each side catch the light differently along the outside of the barrel.
    rng = Random(2512)
    for k in range(STAVES):
        offset = rng.uniform(-0.32, 0.32)
        prev = None
        for z, r, tone in [
            (0, 43, 0.34),
            (2.9, 46, 0.83),
            (8, 47.5, 0.69),
            (18, 48, 0.84),
            (27, 49.4, 0.96),
            (46, 49.9, 1),
            (65, 48.1, 0.94),
            (79, 46, 0.81),
            (87, 45.3, 0.84),
            (94, 44, 0.78),
        ]:
            row = []
            for u, bevel, f in [
                (0, -1.65, 0.38),
                (0.038, -0.31, 0.68),
                (0.096, 0, 1.06),
                (0.5, 0.4, 1.02),
                (0.908, 0, 0.99),
                (0.967, -0.32, 0.85),
                (1, -1.65, 0.35),
            ]:
                a = (k + u) * tau / STAVES + pi / 2
                radius = r + bevel + offset
                light = 0.35 + 0.63 * max(0, cos(a + 2.1)) ** 0.8 + 0.34 * max(0, cos(a - 0.24)) ** 5
                c = shade(WHITE, tone * f * light)
                row.append(
                    m.vert(
                        (radius * cos(a), radius * sin(a), z),
                        c,
                        (k * 128 + 3 + 122 * u, 761 - 755 * z / 94),
                    )
                )
            if prev:
                m.join(prev, row, False)
            prev = row
    # The inside is a continuous cylinder so the meniscus meets it at any level.
    prev = None
    for z, light in [(94, 1), (90, 0.97), (72, 0.86), (47, 0.74), (23, 0.58), (9, 0.47)]:
        row = []
        for i in range(SIDES + 1):
            u = i / SIDES
            a = tau * u + pi / 2
            c = shade(WHITE, light * (0.8 + 0.18 * cos(a - 0.37)))
            row.append(
                m.vert((INNER * cos(a), INNER * sin(a), z), c, (3 + 1018 * u, 1027 + (94 - z) * 5.9))
            )
        if prev:
            m.join(prev, row, False)
        prev = row
    # A dark finished base with a slightly polished wear ring. It only
    # becomes visible once the last of the ale drops out of view.
    hub = m.vert((0, 0, FLOOR), "b57659", map_uv(OAK, 0.5, 0.5))
    prev = None
    for radius, col in [(18, "b1704e"), (28, "ac704e"), (34, "9b5833"), (37, "69351e"), (38, "301216")]:
        row = []
        for i in range(SIDES):
            a = tau * i / SIDES
            x, y = radius * cos(a), radius * sin(a)
            row.append(m.vert((x, y, FLOOR), col, map_uv(OAK, 0.5 + x / 84, 0.5 - y / 94)))
        if prev is None:
            m.fan(row, hub)
        else:
            m.join(row, prev)
        prev = row
    m.disc(43, 0, "59231a", OAK, SIDES, True)
    # A continuous lining behind the cuts.
    m.lathe(
        [(42, 0, "38130e"), (45, 19, "4a1b10"), (47, 46, "3d100f"), (42, 93, "522317")], SIDES, 0.04
    )


def lip(m):
    # Rounded end grain on a thick turned lip, darker under the roll.
    prev = None
    for r, z, l in [
        (43.5, 86, 0.34),
        (46.3, 87.75, 0.55),
        (47, 89, 0.9),
        (47.6, 93, 1),
        (47.3, 95, 0.97),
        (46.2, 96.6, 1),
        (44.6, 97.4, 1),
        (40, 97.5, 0.95),
        (38.65, 96.84, 0.78),
        (38, 95, 0.57),
        (38, 92, 0.52),
    ]:
        row = []
        for i in range(SIDES + 1):
            u = i / SIDES
            a = tau * u + pi / 2
            light = (
                0.61
                + 0.38 * max(0, cos(a + 2.04))
                + 0.21 * max(0, cos(a - 0.1))
                + 0.15 * sin(a * 6) ** 2
            )
            c = shade(WHITE, l * light)
            if z > 95.5:
                c = mix(c, "fff8cb", 0.53 * highlight(a))
            row.append(m.vert((r * cos(a), r * sin(a), z), c, (1030 + 1012 * u, 1510 - (z - 86) * 37)))
        if prev:
            m.join(prev, row, False)
        prev = row
    # Varnish picks up two windows in broad broken arcs.
    for a, b, z, r, f in [
        (-2.85, -2.12, 97.47, 44.43, 1),
        (0.2, 0.89, 97.49, 45, 0.86),
        (1.05, 1.46, 97.46, 44.6, 0.9),
        (-1.38, -1.22, 97.53, 41.15, 0.58),
        (-2.33, -1.73, 96.92, 46.1, 0.42),
        (1.84, 2.29, 97.55, 40.7, 0.37),
    ]:
        prev = None
        for j in range(18):
            u = j / 17
            p = a + u * (b - a)
            k = sin(u * pi) ** 0.63
            half = 0.025 + f * (0.9 + 0.22 * sin(j * 1.4)) * k
            row = [
                m.vert(
                    ((r + s * half) * cos(p), (r + s * half) * sin(p), z + 0.09),
                    mix("d9934c", "fff2ae", (0.65 + 0.31 * k) if s < 0 else 0.79 * k),
                )
                for s in (-1, 1)
            ]
            if prev:
                m.join(prev, row, False)
            prev = row
    # Beads either side of the lip form a thin polished edge.
    m.lathe([(39.3, 97.13, "cc661f"), (39.5, 97.48, "ffca68"), (39.9, 97.62, "b46924")], SIDES, 0.31)


def bright(a):
    return mix(mix("756f79", "ccbac1", 0.54 + 0.34 * cos(5 * a)), "fff2bf", highlight(a))


def iron(m, z, r):
    m.lathe(
        [
            (r - 2, z - 8.7, "24151f"),
            (r + 0.14, z - 8.21, "31212b"),
            (r + 1.41, z - 6.9, "775e4c"),
            (r + 1.46, z - 5.91, bright),
        ],
        SIDES,
        0.24,
    )
    m.lathe(
        [
            (r + 1.45, z - 6, lambda _: (0.7, 0.68, 0.74)),
            (r + 1.55, z - 2.7, "efebfa"),
            (r + 1.64, z + 1.6, lambda _: WHITE),
            (r + 1.48, z + 5.7, "f6f1ed"),
        ],
        SIDES,
        0,
        IRON,
    )
    m.lathe(
        [
            (r + 1.5, z + 5.66, bright),
            (r + 1.5, z + 6.6, lambda a: mix("af9482", "fff6cf", highlight(a))),
            (r + 0.3, z + 7.65, bright),
            (r - 2, z + 7.8, "65442d"),
        ],
        SIDES,
        0.46,
    )
    m.lathe(
        [(r + 1.56, z - 5.7, "191628"), (r + 1.72, z - 5.1, "a59286"), (r + 1.58, z - 4.85, "544159")],
        SIDES,
        0.36,
    )
    m.lathe([(r + 1.65, z + 4.31, "53445b"), (r + 1.61, z + 4.75, "20112a")], SIDES, 0.19)
    # Cold-set rivets, real hemispherical heads with a darker socket behind.
    for k in range(12):
        a = tau * (k + 0.5) / 12
        with m.local(((r + 1.4) * cos(a), (r + 1.4) * sin(a), z), (0, 90, 360 * (k + 0.5) / 12)):
            m.lathe(
                [
                    (3.58, -0.1, "25151b"),
                    (3.23, 0.45, "412638"),
                    (2.75, 0.77, "d99338"),
                    (2.65, 1.34, "ffca57"),
                    (1.92, 1.85, "d78d3e"),
                    (0.56, 2.23, "ffe89b"),
                ],
                10,
                0.62,
            )
            m.disc(0.56, 2.23, "ffd07a", count=10)


def grip(m):
    # Catmull-Rom centreline and parallel rounded octagonal cross sections.
    # Caps run into the body below the iron brackets.
    keys = [
        (-38, 72),
        (-46, 76),
        (-59, 81),
        (-70, 80),
        (-79, 72),
        (-82, 58),
        (-81, 39),
        (-75, 26),
        (-63, 19),
        (-48, 17),
        (-42, 18),
    ]
    pts = list(map(Vector, keys))
    steps = []
    for i in range(len(pts) - 1):
        a, b, c, d = pts[max(0, i - 1)], pts[i], pts[i + 1], pts[min(i + 2, len(pts) - 1)]
        for j in range(3):
            t = j / 3
            steps.append(
                0.5
                * (
                    2 * b
                    + (-a + c) * t
                    + (2 * a - 5 * b + 4 * c - d) * t * t
                    + (-a + 3 * b - 3 * c + d) * t**3
                )
            )
    steps.append(pts[-1])
    prev = None
    for i, (x, z) in enumerate(steps):
        tangent = (steps[min(i + 1, len(steps) - 1)] - steps[max(i - 1, 0)]).normalized()
        nx, nz = tangent.y, -tangent.x
        row = []
        for j in range(13):
            a = tau * j / 12
            # Flatten the long sides of the handle slightly.
            u = (1 if cos(a) >= 0 else -1) * abs(cos(a)) ** 0.78
            v = (1 if sin(a) >= 0 else -1) * abs(sin(a)) ** 0.78
            r = 6.25 + 1.25 * cos(tau * i / (len(steps) - 1)) ** 2
            n = m.normal(nx * u, v, nz * u)
            c = lit("f7be9b", n, 0.52, 9)
            row.append(
                m.vert(
                    (x + nx * r * u, 8.1 * v, z + nz * r * u),
                    c,
                    (1030 + 1000 * i / (len(steps) - 1), 1030 + 41 * j),
                )
            )
        if prev:
            m.join(prev, row, False)
        prev = row
    for x, z, tilt in [(-51, 78, -67), (-54, 17, -96)]:
        with m.local((x, 0, z), (0, tilt, 0)):
            m.lathe(
                [
                    (8.6, -3.8, "3b2431"),
                    (9.35, -3.25, "ffc55d"),
                    (9.5, -2.8, "ca8134"),
                    (9.1, -2.4, "674738"),
                    (9.15, 2.6, "b4560f"),
                    (9.5, 2.9, "ffcd65"),
                    (9.35, 3.48, "d28423"),
                    (8.45, 3.8, "ffe89a"),
                ],
                20,
                0.59,
            )


def occlude(mesh, samples=48):
    """Short visibility rays tint recesses but leave the baked enamel highlights intact."""
    mesh.calc_loop_triangles()
    bvh = BVHTree.FromPolygons(
        [v.co for v in mesh.vertices], [t.vertices[:] for t in mesh.loop_triangles], all_triangles=True
    )
    dirs = []
    for i in range(samples):
        x = 1 - 2 * (i + 0.5) / samples
        a = i * pi * (3 - sqrt(5))
        dirs.append(Vector((sqrt(1 - x * x) * cos(a), sqrt(1 - x * x) * sin(a), x)))
    light = mesh.color_attributes["Light"].data
    for vertex in mesh.vertices:
        n = vertex.normal
        start = vertex.co + n * 0.003
        total = 0.0
        vis = 0.0
        for d in dirs:
            k = d.dot(n)
            if k < 0.02:
                continue
            total += k
            dist = bvh.ray_cast(start, d, 0.165)[3]
            vis += k * (1 if dist is None else min(1, dist / 0.15) ** 0.65)
        strength = 1 - vis / total if total else 0
        c = light[vertex.index].color
        for j, t in enumerate((0.75, 0.88, 0.86)):
            c[j] *= 1 - strength * t


def body():
    m = Mesh("Oak and hammered iron")
    staves(m)
    lip(m)
    iron(m, 15, 48.55)
    iron(m, 74, 47.7)
    grip(m)
    mesh = m.finish()
    occlude(mesh)
    return mesh
