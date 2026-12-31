"""Pull up a chair. Fixed lighting in vertex colours, drawn in one batch behind the table."""

from math import cos, exp, pi, sin

from mesh import Mesh, mix, shade


def beam(m, x, y, z, width, depth, height, colour):
    # Square cut timbers. Light the top edge and leave the underside in shadow.
    front, back = y - depth / 2, y + depth / 2
    left, right = x - width / 2, x + width / 2
    low, high = z - height / 2, z + height / 2
    rim = [(left, front), (right, front), (right, back), (left, back)]
    top = [m.vert((a, b, high), shade(colour, 1.48)) for a, b in rim]
    m.fan(top)
    for i, light in enumerate([0.56, 1, 0.65, 0.45]):
        a, b = rim[i - 1], rim[i]
        m.face(
            m.vert((*a, low), shade(colour, light * 0.67)),
            m.vert((*b, low), shade(colour, light * 0.67)),
            m.vert((*b, high), shade(colour, light)),
            m.vert((*a, high), shade(colour, light)),
        )


def chair(m, span):
    # Turned posts with a rubbed gold lip on each finial.
    for x in (-span / 2, span / 2):
        with m.local((x, 0, 0)):
            end = m.lathe([
                (0.096, -3, "261313"), (0.096, 0.88, "71391e"),
                (0.12, 0.94, "975532"), (0.093, 1, "582414"),
                (0.146, 1.13, "854223"), (0.1, 1.25, "a26033"),
                (0.03, 1.29, "a06032"),
            ], steps=10, spec=0.012)
            m.fan(end)
    beam(m, 0, 0, 0.86, span, 0.145, 0.28, "582812")
    beam(m, 0, 0, 0.31, span, 0.11, 0.135, "492111")
    beam(m, 0, -0.075, 0.955, span - 0.1, 0.02, 0.026, "8d512a")


def window(m):
    # An arched recess with blue evening light above the sill.
    arc = [(cos(pi * i / 16), sin(pi * i / 16)) for i in range(17)]
    def opening(r, y, low, high):
        return [
            m.vert((-r, y, -1.65), low), m.vert((r, y, -1.65), low),
            *[m.vert((x * r, y, 0.57 + z * r), high) for x, z in arc],
        ]
    m.fan(opening(1.12, 0, "252039", "424263"))
    m.join(opening(1.11, -0.14, "341614", "522819"),
           opening(1.35, -0.14, "231014", "351815"))
    beam(m, 0, -0.13, 0, 0.105, 0.12, 3.4, "20121b")
    beam(m, 0, -0.13, 0.04, 2.26, 0.12, 0.105, "25111b")
    beam(m, 0, -0.13, -1.65, 2.93, 0.45, 0.22, "441e15")


def hearth(m):
    beam(m, 0, 0, 0, 2.55, 0.12, 3.35, "1d0d12")
    for x in (-1.42, 1.42):
        for i in range(3):
            beam(m, x, -0.2, i - 1.08, 0.64, 0.56, 0.97, ["984327", "803521", "62291a"][i])
    beam(m, 0, -0.2, 1.28, 3.94, 0.83, 0.67, "66301f")
    beam(m, 0, -0.26, 1.7, 4.32, 1.15, 0.19, "572114")
    beam(m, 0, -0.24, -1.64, 3.98, 1.16, 0.22, "602719")
    # The embers fade into the dark firebox.
    prev = None
    for r, colour in [(0.18, "dc762d"), (0.47, "ac391c"), (0.7, "662213"), (1, "1d0d12")]:
        row = [m.vert((cos(pi * i / 9) * 1.16 * r, -0.12, -0.95 + sin(pi * i / 9) * r), colour)
               for i in range(18)]
        if prev:
            m.join(prev, row)
        else:
            m.fan(row)
        prev = row
    for x, h, lean in [(-0.44, 0.62, -0.15), (0, 1.17, 0.18), (0.42, 0.73, 0.2)]:
        shape = [(-0.25, 0), (-0.32, 0.33), (-0.1, 0.66), (lean, 1),
                 (0.13, 0.65), (0.33, 0.28), (0.23, 0)]
        outline = [m.vert((x + dx, -0.21, -1.35 + dz * h), "c34a1f") for dx, dz in shape]
        m.fan(outline, m.vert((x, -0.21, -1.12), "ffb84c"))
    beam(m, 0, -0.38, -1.42, 1.85, 0.27, 0.16, "542114")


def tavern(t):
    m = Mesh(t.name + " • tavern")
    # Lay out the wall in the gaps between the three opponents. Its light pools
    # stay behind the chairs even though each lens has a different field of view.
    wall = 9.85 * t.unit

    def at_wall(u, v):
        ray = t.point(u * t.w, v * t.h) - t.eye
        return t.eye + ray * ((wall - t.eye.y) / ray.y)

    fire = at_wall(0.395 if t.wide else 0.345, 0.078 if t.wide else 0.118)
    sky = at_wall(0.605 if t.wide else 0.655, 0.078 if t.wide else 0.118)
    prev = None
    for z in [-40, -3, -1, 0, 1, 3, 10]:
        row = []
        for i in [-30, *range(-16, 17), 30]:
            x = i * t.unit
            warm = exp(-((x - fire.x) / (2 * t.unit)) ** 2 - (z / 2.1) ** 2)
            cold = exp(-((x - sky.x) / (2 * t.unit)) ** 2 - (z / 2.1) ** 2)
            colour = mix(mix("160c0f", "622311", warm), "251d29", cold)
            row.append(m.vert((x, wall + 2, fire.z + z * t.unit), colour))
        if prev:
            m.join(prev, row, False)
        prev = row
    with m.local(fire, size=t.unit * (0.5 if t.wide else 0.41)):
        hearth(m)
    with m.local(sky, size=t.unit * (0.56 if t.wide else 0.5)):
        window(m)
    with m.local(at_wall(0.5, -0.022 if t.wide else 0.026), size=t.unit):
        beam(m, 0, -0.36, 0, 32, 0.52, 0.49, "401d14")

    for side in (-1, 0, 1):
        x = side * (0.21 if t.wide else 0.308) * t.w
        y = t.edge + t.unit
        z = -t.unit * ((0.26 if side else 0.06) if t.wide else 0.22)
        distance = t.f + y * sin(t.angle) - (z + 0.6 * t.unit) * cos(t.angle)
        with m.local((x * distance / t.f, y, z), (0, 0, -side * 10), t.unit):
            chair(m, 1.67 if t.wide else 1.12)

    # A dark lip just above the planks, with the outer rails converging into it.
    r = t.unit * 0.18
    beam(m, 0, t.edge, -r * 0.67, 2 * t.half + 2 * r, r, 1.7 * r, "421914")
    for side in (-1, 1):
        beam(m, side * (t.half + r * 0.43), t.edge - 6 * t.unit, -r * 0.67,
             r, 12 * t.unit, 1.7 * r, "391518")
    return m.finish()
