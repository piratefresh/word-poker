"""Rigid parts of the Orbit cabinet, authored in points on a sloped playfield."""

from math import cos, sin, tau, pi, exp, radians

from mesh import Mesh, fade_disc, shadow, shade, mix

SLOPE = radians(19)
DEPTH = 1 / cos(SLOPE)
RADIUS = 11.35  # Ball
LENGTH = 61  # Pivot to flipper tip
BAND = 36  # Bumper skirt
POST = 17  # Radius of the rubber on a pop bumper
PIVOT = (-24, -112, 0)


def finish(m, profile, n=40, cap=False):
    row = m.lathe(profile, steps=n)
    if cap:
        m.fan(row)


def metal(warm=True, power=1):
    """Two strip lights in the chrome, with a dark room between them."""
    ramp = ("793041", "ffac3c", "ffefae") if warm else ("332447", "9190c5", "d7f5ff")

    def reflection(a):
        k = (0.5 + 0.5 * cos(a * 5 + 0.85)) ** 2
        fill = 0.5 + 0.44 * sin(a * 3 + 0.81)
        value = mix(mix(ramp[0], ramp[1], fill), ramp[2], k)
        peak = (0.5 + 0.5 * cos(2 * a - 4.4)) ** 22
        return shade(mix(value, "fff8dd", peak), power)

    return reflection


def solid(ink):
    return lambda a: ink


def roundel(m, x, y, z, r, ink, n=12, cap=True):
    with m.local((x, y, z)):
        finish(m, [(r, 0, metal(False, 0.56)), (r * 0.87, 0.58, ink)], n, cap)


def sparkle(m, x, y, z, r, ink, angle=0):
    with m.local((x, y, z), rot=(0, 0, angle)):
        m.fan(
            [
                m.vert((a * r, b * r, 0), ink)
                for a, b in [
                    (0, 1.4),
                    (-0.22, 0.24),
                    (-1, 0),
                    (-0.22, -0.24),
                    (0, -1.4),
                    (0.22, -0.24),
                    (1, 0),
                    (0.22, 0.24),
                ]
            ]
        )


def ball(m, radius, chrome):
    # Longitude seam behind the subjects. Turn the poles toward the camera's
    # image plane so the reflected cabinet and the planet stripes line up.
    x, y, w, h = (8, 520, 732, 496) if chrome else (8, 8, 1008, 492)
    sides, rings = (32, 20) if chrome else (44, 26)
    with m.local(rot=(19, 0, 0)):
        prev = None
        for j in range(rings + 1):
            v = j / rings
            b = (v - 0.5) * pi
            row = []
            for i in range(sides + 1):
                u = i / sides
                a = (u - 0.5) * tau
                pt = (radius * sin(a) * cos(b), radius * sin(b), radius * cos(a) * cos(b))
                row.append(m.vert(pt, uv=(2 * (x + w * u), 2 * (y + h * (1 - v)))))
            if prev:
                for k in range(sides):
                    if j == 1:
                        m.face(prev[k], row[k + 1], row[k])
                    elif j == rings:
                        m.face(prev[k], prev[k + 1], row[k])
                    else:
                        m.face(prev[k], prev[k + 1], row[k + 1], row[k])
            prev = row


def bumper():
    m = Mesh("Lock")
    guide(m, -1)
    finish(
        m,
        [
            (35.6, 0.2, solid("160d2d")),
            (36, 3, metal(False, 0.33)),
            (36, 5, metal()),
            (35, 6.5, solid("ffb339")),
            (34.3, 6.7, solid("ffeda9")),
            (33.6, 7, "ce5841"),
            (32.8, 7.2, metal(True)),
            (31, 7.7, "56132f"),
            (29.6, 8, "270f32"),
            (24, 8, "5f1a4b"),
            (23.4, 8.6, metal()),
            (22.4, 10.7, metal(False)),
        ],
        n=56,
        cap=True,
    )
    for i in range(12):
        a = tau * i / 12
        x, y = 27.7 * cos(a), 27.7 * sin(a)
        roundel(m, x, y, 8.24, 2.18, metal(), 10)
        m.drop((x, y, 8.56), (1.51, 1.51, 1.25), "ffcd6a" if i % 2 else "ef7351", 0.52, 8, 3)
    # The last twelve vertices are the three lit lenses under the lane inserts.
    for hot in (False, True):
        size = 1.32 if hot else 1
        for i, ink in enumerate(["c44566", "ec654f", "ffc064"]):
            x, y = -6 + 1.6 * i, -72 + 9 * i
            m.fan(
                [
                    m.vert(
                        (x + a * size, y + b * size, -0.45 if hot else 0.18),
                        ("fff9ba" if b > 0 else "ff9b31") if hot else shade(ink, 0.58),
                    )
                    for a, b in [(-4.3, 0), (0, 4.45), (4.3, 0), (0, 1.6)]
                ]
            )
    return m.finish()


def guide(m, side, short=False):
    # Two bent nickel wires return into brass sockets outside the ball lane.
    for offset in (-4.0, 4.0):
        trail = []
        for i in range(17):
            u = i / 16
            x = 22 + 13 * sin(pi * u) ** 0.78
            if short:
                x = 28 + 11 * u + 9 * sin(pi * u)
            y = -(30 + u * 66) if not short else -(11 + 31 * u)
            z = 1 + 9 * min(1, (sin(pi * u) * 1.86) ** 0.7)
            trail.append(((x + offset) * side, y, z))
        for x, y, z in [trail[0], trail[-1]]:
            roundel(m, x, y, z, 3.22, metal(), 10)
        prev = None
        for i, (x, y, z) in enumerate(trail):
            # Section from the foot to the top and back on the visible side.
            row = []
            for j, (dx, dz, ink) in enumerate(
                [
                    (-1.95, -1.32, "180c37"),
                    (-1.73, 0.49, "515181"),
                    (-0.69, 1.9, "ccddf9"),
                    (0.32, 2, "9985cc"),
                    (0.91, 1.55, "24204a"),
                    (1.66, 0.37, "695ca8"),
                    (1.86, -1.16, "190942"),
                ]
            ):
                f = 0.56 + 0.43 * cos(i * 1.12 + j * 0.21)
                row.append(m.vert((x + dx, y, z + dz), mix(ink, "fff0ba", f**21 * 0.62)))
            if prev:
                m.join(prev, row, False)
            prev = row
        for u in (8,) if short else (4, 12):
            x, y, z = trail[u]
            for dy in [-0.79, 0.79]:
                color = "ffa757" if dy < 0 else "fff3b9"
                m.fan(
                    [
                        m.vert((x - offset * side + a, y + dy + b, z + 2.16), color)
                        for a, b in [(-6.6, -0.81), (6.6, -0.81), (6.6, 0.81), (-6.6, 0.81)]
                    ]
                )


def cap():
    m = Mesh("Cherry glass")
    finish(
        m,
        [
            (20, 8, "45102a"),
            (21.8, 10, metal()),
            (22.8, 11.6, "9e0a3d"),
            (22.8, 14.2, solid("fe305f")),
            (22, 15.4, solid("ff8290")),
            (21.5, 16.45, "ff415a"),
            (19.6, 17.2, "ca103b"),
            (18.7, 17.45, metal()),
            (18, 17.5, solid("fff1c1")),
            (17.5, 17.5, "7b0729"),
            (15.6, 17.8, "da0839"),
            (9, 18.5, "ff5156"),
            (0.3, 19, "dd1237"),
        ],
        48,
        True,
    )
    # A cut foil star with alternating bright and shadow facets.
    prev = None
    for k, z, c in [
        (1.04, 17.93, solid("961539")),
        (1.02, 19.3, metal()),
        (0.985, 20, solid("fff6ca")),
        (0.83, 20.55, solid("ffcb46")),
    ]:
        row = []
        for j in range(10):
            a = pi / 2 + tau * j / 10
            r = (16 if j % 2 == 0 else 8.4) * k
            row.append(m.vert((cos(a) * r, sin(a) * r, z), c(a)))
        if prev:
            m.join(prev, row)
        prev = row
    for j in range(10):
        color = [
            "ffe680",
            "ffb525",
            "fff5af",
            "ffb233",
            "ffdf5b",
            "ff8e25",
            "ffc842",
            "ffac26",
            "ffe79c",
            "fff3b6",
        ][j]
        a, b = (pi / 2 + tau * i / 10 for i in [j, j + 1])
        r, t = (13.28, 6.972) if j % 2 == 0 else (6.972, 13.28)
        m.face(
            m.vert((0, 0, 24.9), "fff9ce"),
            m.vert((cos(a) * r, sin(a) * r, 20.55), color),
            m.vert((cos(b) * t, sin(b) * t, 20.55), color),
        )
    return m.finish()


def jackpot():
    m = Mesh("Jackpot")
    finish(
        m,
        [
            (35.75, 5.75, solid("ff8432")),
            (35.3, 6.9, solid("fffce0")),
            (33.8, 7.14, solid("fff0aa")),
            (32.9, 7.53, solid("ff9837")),
        ],
        56,
    )
    for i in range(12):
        a = tau * i / 12
        x, y = 27.7 * cos(a), 27.7 * sin(a)
        with m.local((x, y, 9.1)):
            finish(
                m,
                [
                    (2.46, 0, solid("ff943b")),
                    (2.13, 0.65, solid("fff7aa")),
                    (1.6, 1.2, solid("fffcec")),
                ],
                10,
                True,
            )
    edge = len(m.points)
    flare(m)
    return m.finish(), edge


def plinth(wide):
    m = Mesh("Orrery wide" if wide else "Orrery")
    if wide:
        guide(m, 1, True)
    else:
        with m.local((2, 0, 0), size=0.895):
            guide(m, 1)
    finish(
        m,
        [
            (29, 0.4, "0d132d"),
            (30, 3.3, metal(False)),
            (29.8, 4.4, solid("3079fc")),
            (29, 5.2, solid("88feff")),
            (27.8, 5.6, solid("14b9ff")),
            (27, 6, metal(False)),
            (25.6, 6.5, "2b1c61"),
            (23, 6.8, "1b0b48"),
            (18, 7.3, "42128b"),
            (16, 8, metal(True)),
            (15, 10.4, metal(False)),
        ],
        48,
        True,
    )
    return m.finish()


def saturn():
    m = Mesh("Solstice")
    ball(m, 24, False)
    with m.local(rot=(-45, -11, 15)):
        finish(
            m,
            [
                (28.2, -0.6, metal(False)),
                (28.1, 1.3, solid("93fcff")),
                (29.6, 1.5, solid("fff4a1")),
                (30, 1.6, solid("e96d3d")),
                (32.2, 1.9, metal()),
                (35, 1.7, solid("ffeaa3")),
                (35.7, 1.5, metal()),
                (36.2, 0.1, solid("ff7438")),
                (36.1, -1.55, solid("a22546")),
                (28.2, -1.6, metal()),
            ],
            n=60,
        )
        finish(
            m,
            [
                (37.8, -1.4, "247afd"),
                (38.8, -0.25, solid("36dfff")),
                (38.5, 0.65, solid("e1ffff")),
                (37.3, 1, solid("45f2ff")),
                (36.8, 0.3, metal(False)),
            ],
            64,
        )
    return m.finish()


def moons():
    m = Mesh("Icy moons")
    for i, (r, a, fill) in enumerate([(5.3, 3.64, "67eeff"), (3.55, 0.39, "ffee95")]):
        x, y = 37.65 * cos(a), 37.65 * sin(a)
        m.drop((x, y, 1.47), (r, r, r), fill, 0.85, 16, 9)
        m.drop(
            (x - 0.27 * r, y + 0.25 * r, 1.47 + 0.92 * r),
            (0.29 * r, 0.24 * r, 0.13 * r),
            "fffde7",
            0.8,
            8,
            4,
        )
    return m.finish()


def outline(k=0):
    for x, radius, p, n in [(LENGTH, 7.6, -0.5, 14), (0, 11.8, 0.5, 18)]:
        for i in range(n + 1):
            a = pi * (p + i / n)
            yield (x + cos(a) * (radius - k), sin(a) * (radius - k))


def blade(m, profile, cap=False):
    last = None
    for k, z, color in profile:
        row = []
        for x, y in outline(k):
            light = 0.6 + 0.35 * sin(x * 0.07 + 0.65) + 0.16 * cos(y * 0.17)
            c = color(x, y) if callable(color) else shade(color, max(0.33, light))
            row.append(m.vert((x, y, z), c))
        if last:
            m.join(last, row)
        last = row
    if cap:
        m.fan(last)


def chevron(m, i, z, hot=False):
    d = [1, 0.87, 0.75][i] * (0.76 if hot else 1)
    points = [(0, -4.7), (4.2, -4.7), (8.55, 0), (4.2, 4.7), (0, 4.7), (4.34, 0)]
    color = (["fffed0", "fff0bb", "fffbc6"] if hot else ["c72b46", "ef5637", "ff9631"])[i]
    m.fan([m.vert((14 + 13.3 * i + x * d + int(hot) * 0.91, y * d, z), color) for x, y in points])


def flipper():
    m = Mesh("Ivory and gum rubber")

    def polished(x, y):
        return mix("ffc976", "fff9dd", 0.57 + 0.34 * cos(0.043 * x + 0.83) + 0.034 * y)

    def brass(x, y):
        return metal()(x * 0.084 + y * 0.09)

    finish(
        m,
        [
            (15.3, 0.45, solid("160a29")),
            (15.3, 1.22, metal(False)),
            (14.42, 2, solid("5096ff")),
            (13.9, 2.55, solid("7bffff")),
            (12.86, 2.83, metal(False)),
            (11.2, 3.16, solid("170924")),
        ],
        28,
        True,
    )
    blade(
        m,
        [
            (-0.6, 3.35, "45102d"),
            (-1.67, 4.8, "a80c3f"),
            (-1.67, 8.72, "fa174b"),
            (-1.21, 9.6, lambda x, y: "ff8198"),
            (-0.1, 10.02, "f71142"),
            (1.34, 10.07, "bd0827"),
            (1.87, 10.2, "90082a"),
            (2.52, 11.59, brass),
            (2.85, 12.07, lambda x, y: "fff8cd"),
            (3.48, 12.4, polished),
        ],
        True,
    )
    with m.local((0, 0, 12.48), rot=(0, 0, 31)):
        finish(
            m,
            [
                (6.4, 0, solid("dc6335")),
                (6.27, 0.5, metal()),
                (5, 1.3, metal()),
                (4.65, 1.65, solid("442441")),
                (4.29, 2.2, metal(False)),
                (3.73, 2.45, solid("e9def0")),
            ],
            24,
            True,
        )
        m.fan(
            [
                m.vert((x, y, 2.54), "321f39")
                for x, y in [(-2.98, -0.84), (2.98, -0.84), (2.98, 0.84), (-2.98, 0.84)]
            ]
        )
    for i in range(3):
        chevron(m, i, 12.49)
    m.fan(
        [
            m.vert((x, y, 12.51), metal()(y * 0.2))
            for x, y in [(53.4, 0), (58, -2.75), (62, 0), (58, 2.75)]
        ]
    )
    for i in range(3):
        chevron(m, i, 11.86, True)
    return m.finish()


def blade_shadow():
    m = Mesh("Blade occlusion", "Glass")
    last = None
    for k, a in [(-10, 0), (-5, 0.2), (-1, 0.47), (2, 0.61)]:
        row = [m.vert((x + 1.7, y - 3.3, 0.25), "080319", alpha=a) for x, y in outline(k)]
        if last:
            m.join(last, row)
        last = row
    m.fan(last)
    return m.finish()


def marble():
    m = Mesh("Silver")
    ball(m, RADIUS, True)
    return m.finish()


def grounding(part):
    m = Mesh(part + " falloff", "Glass")
    if part == "Ball":
        shadow(m, 0, 0, RADIUS * 0.98, RADIUS * 0.93, 0.96, 0.42, 0.58)
    else:
        r = BAND if part == "Left" else 30
        ink = "ff314c" if part == "Left" else "24dafa"
        shadow(m, 0, -3, r, r, 0.93, 0.2, 0.39)
        fade_disc(
            m,
            0,
            -2,
            r * 1.69,
            r * 1.69,
            0.31,
            [(0, ink, 0.04), (0.58, ink, 0.74), (0.65, ink, 0.32), (0.83, ink, 0.06), (1, ink, 0)],
        )
    return m.finish()


def flare(m):
    for x, y, r in [
        (26, 22, 7.8),
        (38, 9, 3.4),
        (13, 29, 3.6),
        (-21, 23, 3.13),
        (-27, -17, 4.1),
        (23, -26, 5.6),
        (-9, -32, 2.4),
    ]:
        sparkle(m, x, y, 19, r, "ffbf42", 12)
        sparkle(m, x, y, 19.3, r * 0.69, "fffee1", 12)


def pop_bumper(cool):
    """Rubber skirt, sprung glass cap and the light it throws, drawn back to front."""
    m = Mesh("Ice pop" if cool else "Solar pop", "Glass")
    low, mid, high, white = (
        ("18376f", "118ddc", "41f4ff", "cdffff")
        if cool
        else ("771934", "e14624", "ffc044", "fff7bc")
    )
    fade_disc(
        m, 0, -3, 23, 23, 0.18, [(0, "0b021a", 0.86), (0.76, "0b021a", 0.62), (1, "0b021a", 0)], 20
    )
    halo = len(m.points)
    fade_disc(
        m,
        0,
        1,
        38,
        38,
        0.4,
        [(0, high, 0.96), (0.48, high, 0.7), (0.74, mid, 0.26), (1, mid, 0)],
        20,
    )
    foot = len(m.points)
    finish(
        m,
        [
            (16.5, 0.6, solid("1a0d2d")),
            (POST, 3.1, metal(False, 0.51)),
            (16.8, 4.5, metal()),
            (15.6, 5.6, solid("ffe8ad")),
            (14.8, 5.9, solid("251435")),
            (13.3, 6.1, low),
            (12.3, 6.25, "120922"),
        ],
        24,
        True,
    )
    cap = len(m.points)
    finish(
        m,
        [
            (11.6, 6.3, low),
            (11.9, 8.5, solid(mid)),
            (11.5, 10, solid(high)),
            (10.4, 10.5, solid(white)),
            (9.5, 10.85, low),
            (8.8, 11.2, mid),
            (5.5, 12.1, low),
            (2, 12.7, mid),
        ],
        22,
        True,
    )
    sparkle(m, 0, 0, 13, 5.4, high)
    sparkle(m, 0, 0, 13.1, 3.65, white)
    lamp = len(m.points)
    finish(
        m,
        [
            (14.4, 6.5, solid(high)),
            (13.4, 6.9, solid(white)),
            (11.8, 7.1, solid(mid)),
            (10, 11, solid(white)),
            (8.9, 11.6, solid(high)),
            (3.2, 13, solid(mid)),
        ],
        22,
        True,
    )
    sparkle(m, 0, 0, 13.3, 6.2, "ffffff")
    for i in range(6):
        a = i * tau / 6 + 0.28
        sparkle(m, 21 * cos(a), 21 * sin(a), 9, 2.55 if i % 2 else 3.8, white, 360 * i / 6 - 75)
    return m.finish(), halo, foot, cap, lamp


def burst():
    m = Mesh("Warm spill", "Glass")
    fade_disc(
        m,
        0,
        -5,
        64,
        64,
        30,
        [
            (0, "fffccc", 0.58),
            (0.28, "ffe142", 0.38),
            (0.52, "ff9930", 0.4),
            (0.74, "ff661f", 0.22),
            (1, "ff3a28", 0),
        ],
    )
    return m.finish()


def movable_parts():
    return dict(
        Lock=bumper(),
        Star=cap(),
        Crown=jackpot(),
        Solar=pop_bumper(False),
        Ice=pop_bumper(True),
        Flash=burst(),
        Globe=saturn(),
        Moons=moons(),
        Paddle=flipper(),
        Shade=blade_shadow(),
        Silver=marble(),
        BallShadow=grounding("Ball"),
        LeftShadow=grounding("Left"),
        RightShadow=grounding("Right"),
    )


def deck(w, h, wide):
    m = Mesh("Broadside" if wide else "Broadside tall", "Playfield")

    def corner(x, y):
        uv = (1984 - 2.4 * y, 12 + 2.4 * x) if wide else (64 + 2.4 * x, 12 + 2.4 * y)
        return m.vert((x, -y * DEPTH, 0), uv=uv)

    m.face(corner(0, 0), corner(0, h), corner(w, h), corner(w, 0))
    perimeter(m, w, h)
    return m


def perimeter(m, w, h):
    # A scalloped aluminium extrusion. Step through the top edge, right
    # rail, toe and return rail, placing the tube inside the fluted groove.
    r = 44 if h > w else 52

    def loop(d, z, paint):
        row = []
        for side, (x, y) in enumerate([(r, r), (r, h - r), (w - r, h - r), (w - r, r)]):
            for j in range(13):
                a = pi / 2 + side * pi / 2 + j * pi / 24
                px, py = x + cos(a) * (r - d), y - sin(a) * (r - d)
                c = paint(px, py, a)
                t = min(1, max(0.18, (py - 6) / (0.24 * h)))
                if py > h * 0.58:
                    t = max(0.26, 1 - (py - h * 0.58) / (0.33 * h))
                if w > h and px > w - 22 and py > h * 0.49:
                    t *= 0.43
                row.append(m.vert((px, (-py + z * sin(SLOPE)) * DEPTH, z), shade(c, t)))
            # Give the vertical runs enough stops for a long soft reflection.
            if side % 2 == 0:
                for j in range(1, 19):
                    py = r + j * (h - 2 * r) / 19
                    if side == 2:
                        py = h - py
                    px = d if not side else w - d
                    c = paint(px, py, pi if not side else 0)
                    t = min(1, max(0.18, (py - 6) / (0.24 * h)))
                    if py > h * 0.58:
                        t = max(0.26, 1 - (py - h * 0.58) / (0.33 * h))
                    if w > h and px > w - 22 and py > h * 0.49:
                        t *= 0.43
                    row.append(m.vert((px, (-py + z * sin(SLOPE)) * DEPTH, z), shade(c, t)))
        return row

    def chrome(x, y, a):
        return metal(False, 0.89)(a + y * 0.017)

    def tube(x, y, a):
        return mix("fb2863", "21efff", min(1, max(0, (x / w - 0.34) * 3)))

    def constant(c):
        return lambda x, y, a: c

    last = None
    for d, z, paint in [
        (-3, 0.2, constant("0c091d")),
        (-0.8, 1.3, constant("663987")),
        (0.1, 1.8, chrome),
        (1.2, 2.5, constant("29143d")),
        (2.5, 3, constant("701959")),
        (3.25, 3.4, tube),
        (4.4, 3.53, tube),
        (5.1, 3, constant("581466")),
        (5.6, 2.82, constant("080921")),
        (7.3, 2.86, chrome),
        (7.95, 2.1, constant("281741")),
        (12.3, 1.85, constant("151231")),
        (12.9, 2.2, chrome),
        (13.62, 2.1, constant("3d2a74")),
        (14.1, 0.44, constant("120827")),
        (15.8, 0.38, constant("270f45")),
        (16.28, 0.32, tube),
        (16.79, 0.27, tube),
        (17.26, 0.24, constant("281865")),
    ]:
        row = loop(d, z, paint)
        if last:
            m.join(last, row)
        last = row


def railing(w, h, wide):
    key = "Wide" if wide else "Tall"
    m = deck(w, h, wide)

    # One lamp circuit runs all the way around the rim. Leave the corners
    # near the opponents' role badges and the betting buttons dark.
    def line(a, b, n):
        return [a + (b - a) * i / (n - 1) for i in range(n)]

    side = line(66, h - 64, 12 if wide else 20)
    across = line(90, w - 90, 16 if wide else 6)
    stations = [(10.1, y) for y in reversed(side)] + [(x, 6.9) for x in across]
    stations += [(w - 10.1, y) for y in side]
    # The call button's glow occupies the portrait drain. The two
    # landscape tile-choice labels sometimes sit against the lower rail.
    if wide:
        stations += [(x, h - 8.8) for x in reversed(across) if not (344 < x < 398 or 542 < x < 596)]
    lamps = Mesh(key + " circuit")
    glow = Mesh(key + " diffuser", "Glass")
    banks = [[] for _ in range(8)]
    bloom = [[] for _ in range(8)]
    for i, (x, y) in enumerate(stations):
        r = 3.12 if x < 16 or x > w - 16 else 2.28
        if y < 10 or (wide and x > w - 16 and y > 190):
            r = 1.72
        if wide and (y < 10 and 370 < x < 465 or x > w - 16 and 199 < y < 335):
            continue
        y3 = (-y + 3 * sin(SLOPE)) * DEPTH
        with m.local((x, y3, 3.02)):
            finish(
                m,
                [
                    (r + 0.67, -0.7, metal(False, 0.38)),
                    (r + 0.34, 0.03, metal(True, 0.86)),
                    (r, 0.18, solid("190b2b")),
                ],
                8,
                True,
            )
            fill = ["fc8c43", "ef367c", "916dea", "45d6ff"][i % 4]
            k = 0.52 if 48 < y < h * 0.59 else 0.16
            finish(
                m,
                [
                    (r * 0.9, 0.24, solid(shade(fill, 0.19 * k))),
                    (r * 0.72, 1.22, solid(shade(fill, 0.81 * k))),
                    (r * 0.27, 1.49, solid(shade(fill, k))),
                ],
                8,
                True,
            )
        # The cap starts just under the opaque face. One morph per bank
        # raises its lenses. Each lens occupies its own short part of the wave.
        start = len(lamps.points)
        with lamps.local((x, y3, 2.3)):
            finish(
                lamps,
                [
                    (r * 0.96, 0, solid("ffa331")),
                    (r * 0.81, 0.43, solid("ffda6d")),
                    (r * 0.48, 0.81, solid("fffbe4")),
                ],
                8,
                True,
            )
        bank = min(7, i * 8 // len(stations))
        banks[bank].append(range(start, len(lamps.points)))
        start = len(glow.points)
        peak = 0.84 if 46 < y < h * 0.62 else 0.54
        fade_disc(
            glow,
            x,
            y3,
            r * 3.9,
            r * 4.6,
            5.8,
            [
                (0, "fff9c2", peak),
                (0.28, "ffb022", peak * 0.82),
                (0.61, "ff7426", peak * 0.27),
                (1, "ff4364", 0),
            ],
            steps=8,
        )
        bloom[bank].append(range(start, len(glow.points)))
    # All the enamel after the four field vertices samples the white corner.
    m.uv[4:] = [(2032 / 2048, 1 - 16 / 2048)] * (len(m.uv) - 4)
    return m.finish(), lamps.finish(), banks, glow.finish(), bloom
