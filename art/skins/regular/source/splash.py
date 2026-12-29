"""First-hit foam. Sample one continuous crest, the drops that detach from
it, and two short runs down the outside of the lip as Blender shape keys."""

from math import cos, exp, pi, radians, sin, tau

from ale import CREAM
from mesh import Mesh, map_uv, mix, shade
from motion import FPS, SERVE, hand, smooth
from tankard import FULL

# Frame offsets after contact. Use the open crest for the reference mesh
# so its UVs and smooth lighting survive when the other poses collapse.
APEX = 5
STOPS = (0, 2, APEX, 9, 13, 18, 24, 32, 45)


# The head kicks up against the back wall, then rolls over the near rim.
# Leave the centre open enough to read the amber liquid from the game camera.
def fold(a, frame, r=28, h=1, flare=1):
    j = sin(3 * a + 0.92)
    t = max(0, frame - 0.75 * j)
    rise = smooth((t - 0.65) / 4.4) * (1 - smooth((t - 5.3) / 7.9))
    spread = smooth((t - 1.5) / 6.1) * (1 - smooth((t - 8) / 7.1))
    back = smooth((t - 5.9) / 6.7) * (1 - smooth((t - 13) / 8.4))
    u = a - 0.31 * spread + 0.032 * sin(a * 6)
    rattle = 0.84 + 0.10 * sin(a * 11 - 0.3) + 0.06 * cos(a * 18 + 0.7)
    front = exp((cos(a + 0.54) - 1) / 0.46**2)
    side = exp((cos(a - 2.32) - 1) / 0.345**2)
    tip = exp((cos(a - 2.21) - 1) / 0.149**2)
    curl = exp((cos(a + 0.17) - 1) / 0.17**2)
    left = exp((cos(a - 3.07) - 1) / 0.29**2)
    height = (front * 19 + curl * 9 + side * 39 + tip * 13 + left * 16) * rise
    height += (side * 9 + front * 16) * back
    reach = (front * 21 + side * 19 + left * 12) * spread + front * 6 * back
    radius = r + flare * reach
    z = -8 + min(1, rise + 0.68 * back) * (6.25 + 3 * j) + h * rattle * height
    return radius * cos(u), radius * sin(u), z


def pearl(m, centre, scale, gold=False):
    start = len(m.colors)
    m.drop(centre, scale, "fffadc" if not gold else "ffde8e", 0.75, 7, 4)
    # The bubbles are translucent. Light also reaches the underside.
    for i in range(start, len(m.colors)):
        c = mix(m.colors[i], "fff2c6", 0.32)
        m.colors[i] = (*c, 1)


def crest(m, frame):
    prev = None
    for r, h, flare, tint in [
        (13, -0.25, 0, 0.66),
        (17, 0.39, 0.17, 0.85),
        (21, 0.78, 0.64, 0.98),
        (25, 0.95, 0.90, 1),
        (28, 1, 1, 1),
        (31, 0.92, 0.98, 0.94),
        (34, 0.54, 0.71, 0.82),
        (36, -0.24, 0, 0.65),
    ]:
        row = []
        for i in range(72):
            a = tau * i / 72
            x, y, z = fold(a, frame, r, h, flare)
            color = mix("f0a13e", "fffbe4", smooth(0.28 + h * 0.99))
            color = shade(color, tint * (0.93 + 0.07 * cos(5 * a + 2 * h)))
            row.append(m.vert((x, y, z), color, map_uv(CREAM, 0.5 + x / 123, 0.5 - y / 123)))
        if prev:
            m.join(row, prev)
        prev = row
    for deg, size in [
        (-46, 3.7),
        (-27, 4.6),
        (-14, 3.8),
        (-9, 3.6),
        (113, 3.1),
        (118, 4.8),
        (123, 3.7),
        (132, 2.5),
        (145, 3.8),
        (175, 3.7),
        (182, 2.7),
        (-20, 4.1),
    ]:
        a = radians(deg)
        x, y, z = fold(a, frame)
        w = 0.001 + size * smooth((frame - 1) / 4) * (1 - smooth((frame - 8) / 6))
        pearl(m, (x, y, z - 0.45 * w), (w * 1.17, w, w))


# Angular origin, time of release, time aloft, height, throw, radius.
DROPS = [
    (-57, 5, 13, 38, 32, 2.8),
    (-42, 4, 18, 52, 30, 3.1),
    (-31, 4, 14, 33, 29, 2.3),
    (-17, 5, 14, 40, 22, 1.7),
    (-11, 4, 18, 35, 23, 2.5),
    (10, 5, 13, 37, 19, 1.9),
    (93, 5, 14, 26, 17, 1.4),
    (109, 5, 15, 44, 34, 2.6),
    (122, 4, 17, 63, 30, 3.45),
    (137, 5, 14, 46, 25, 2.35),
    (150, 5, 17, 43, 36, 1.92),
    (180, 5, 14, 27, 26, 2.8),
    (193, 5, 17, 35, 25, 1.7),
    (-69, 5, 12, 24, 26, 2.2),
]


def spray(m, frame):
    for i, (deg, start, duration, height, travel, size) in enumerate(DROPS):
        a = radians(deg)
        t = max(0, min(1, (frame - start) / duration))
        r = 24 + travel * t
        centre = (cos(a) * r, sin(a) * r, 7 + 4 * height * t * (1 - t) - t * 12)
        amount = 0.001 + smooth((frame - start) / 3.2) * (1 - smooth((t - 0.63) / 0.37))
        w = size * amount
        pearl(m, centre, (w, w, w * (1 + abs(2 * t - 1) * 0.74)), i % 4 == 0)

    # Four blobs detach from the advancing side of the roll. Their
    # downward parabolas meet the felt on a sampled pose. Flatten on
    # contact and recede into the nap while the thin stream is still visible.
    for deg, reach, lift, size, end in [
        (-38, 63, 37, 3.5, 24),
        (-42, 69, 49, 2.05, 24),
        (-27, 60, 27, 2.4, 18),
        (-54, 56, 26, 1.85, 18),
    ]:
        a = radians(deg)
        t = max(0, min(1, (frame - 4) / (end - 4)))
        wet = smooth((frame - end + 3) / 3)
        r = 35 + (reach - 35) * t
        amount = smooth((frame - 3) / 3) * (1 - smooth((frame - 28) / 15))
        width = max(0.001, size * amount)
        z = 9 + 4 * lift * t * (1 - t) - (9 + FULL - 0.39) * t * t
        centre = (r * cos(a), r * sin(a), z)
        pearl(
            m, centre, (width * (1 + 0.42 * wet), width * (1 + 0.2 * wet), width * (1.26 - 1.08 * wet))
        )


def dribble(m, frame):
    # Two joined rolls pour over the rim. Their roots taper into
    # the lip, and the rounded ends hang for a few frames.
    for a, delay, length, width in [(-0.96, 0, 33, 6.1), (-1.213, 2, 12, 4.8)]:
        t = frame - delay
        pour = smooth((t - 2) / 6.4)
        run = smooth((t - 5) / 12)
        vanish = smooth((t - 22) / 20)
        volume = pour * (1 - vanish)
        prev = None
        for j, (d, z, width_at, drop) in enumerate(
            [
                (24, -1, 1.22, 0),
                (34, 5, 1.73, 0),
                (41, 6.9, 1.53, 0),
                (45, 6, 1.32, 0),
                (47, 4, 1.04, 0.09),
                (48.3, 3, 0.63, 0.48),
                (48.6, 3, 0.71, 0.72),
                (49, 3, 0.9, 0.86),
                (49, 2, 0.8, 0.96),
                (49, 1, 0.46, 1),
                (49, 0.4, 0.01, 1.01),
            ]
        ):
            row = []
            ux = cos(a)
            uy = sin(a)
            tilt = min(1, max(0, (j - 2) / 2.0)) * pi / 2
            thickness = width * width_at * max(0.001, volume)
            for i in range(9):
                b = tau * i / 9
                radius = 27 + (d - 27) * pour + thickness * cos(b) * sin(tilt) - vanish * 2
                y = thickness * sin(b) + 1.25 * sin(3.7 * drop) * run
                h = (
                    -7
                    + (z + 7) * pour
                    - length * drop * run
                    + thickness * cos(b) * cos(tilt) * 0.79
                    - vanish * 2
                )
                color = shade("fff4c9", 0.73 + 0.25 * cos(b - 0.28) + 0.04 * sin(3 * b))
                row.append(
                    m.vert(
                        (radius * ux - y * uy, radius * uy + y * ux, h),
                        color,
                        map_uv(CREAM, 0.45 + 0.16 * cos(b), 0.12 + 0.067 * j),
                    )
                )
            if prev:
                m.join(row, prev)
            prev = row
        m.fan(row, down=True)
        for off, r, z, w in [
            (-0.102, 42, 8.2, 4.6),
            (0.055, 45, 8.7, 4.4),
            (0.174, 46, 7, 2.7),
            (0.088, 47.5, 5.3, 3.4),
        ]:
            radius = 27 + (r - 27) * pour - 3 * vanish
            k = w * max(0.001, volume)
            pearl(
                m,
                (radius * cos(a + off), radius * sin(a + off), -7 + (z + 7) * pour - 3 * vanish),
                (k, k, 0.9 * k),
            )


def pose(frame):
    m = Mesh("Breaking foam")
    crest(m, frame)
    spray(m, frame)
    dribble(m, frame)
    return m


def make():
    return pose(APEX).finish()


def bind(ob):
    if not ob.data.shape_keys:
        ob.shape_key_add(name="Crest")
        for frame in STOPS:
            if frame == APEX:
                continue
            key = ob.shape_key_add(name=f"Splash{frame:02d}", from_mix=False)
            vertices = pose(frame).points
            assert len(vertices) == len(key.data)
            key.data.foreach_set("co", [v for pos in vertices for v in pos])
            for offset in STOPS:
                key.value = float(offset == frame)
                key.keyframe_insert(data_path="value", frame=1 + round(SERVE * FPS) + offset)
        action = ob.data.shape_keys.animation_data.action
        for fc in action.layers[0].strips[0].channelbags[0].fcurves:
            for pt in fc.keyframe_points:
                pt.interpolation = "LINEAR"

    def reveal(t):
        ob.location.z = FULL * 0.01
        k = 1 if SERVE <= t < SERVE + STOPS[-1] / FPS else 0.00001
        ob.scale = (k, k, k)

    hand(ob, ["scale"], reveal)
