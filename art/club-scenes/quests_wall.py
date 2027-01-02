"""Quests TV wall: the whole wall for large windows, and the room and sign that stand over the cabinet.
blender -b --factory-startup --python-exit-code 1 -P art/club-scenes/quests_wall.py -- <output directory> [samples] wall|room|crown
One unit is 100 points at y = 0. Each scene also writes <name>-quads.json: its screens' corners in those points.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from kit import *  # noqa: F403
bpy.ops.wm.read_factory_settings(use_empty=True)
OUT, SAMPLES, NAME = sys.argv[sys.argv.index("--") + 1:]
COPPER, CABINET, RED, DARK = "e0a040", "3a1a50", "c22f50", "2a1a45"
QUADS = {}

def screen(name, x, z, w, h, t=0.055):
    """A framed TV by its glass's bottom centre. Its glass is drawn by the page."""
    face("screen", [(x - w / 2, -0.02, z), (x + w / 2, -0.02, z), (x + w / 2, -0.02, z + h), (x - w / 2, -0.02, z + h)], ["1c1240", "1c1240", "33205e", "33205e"], True)
    a, b, c, d = x - w / 2, x + w / 2, z, z + h
    for k, (e, hi, lo) in enumerate(((t, "f3b452", "c9772e"), (t * 0.42, "8a4516", "ffd27a"))):
        for q, col in (([(a - e, d), (b + e, d), (b + e, d + e), (a - e, d + e)], hi), ([(a - e, c - e), (b + e, c - e), (b + e, c), (a - e, c)], lo),
                       ([(a - e, c), (a, c), (a, d), (a - e, d)], "e0943c" if not k else "b8641f"), ([(b, c), (b + e, c), (b + e, d), (b, d)], "d98a35" if not k else "e0943c")):
            face("frames", [(u, -0.13 - 0.005 * k, v) for u, v in q], col, True)
    QUADS[name] = [here((x + a * w / 2, -0.02, z + b * h)) for a, b in ((-1, 1), (1, 1), (1, 0), (-1, 0))]

def column(x, z0, z1, y=-0.05, w=0.2):
    """A wing's outer edge: a dark pillar with a gold inlay and a cap at each end."""
    slab("set", (x, y + 0.14, (z0 + z1) / 2), (w, 0.34, z1 - z0), "6a1838", 0.03)
    box("frames", (x, y - 0.04, (z0 + z1) / 2), (0.05, 0.02, z1 - z0 - 0.5), "e0943c", raw=True)
    for z in (z0 + 0.06, z1 - 0.02):
        slab("set", (x, y + 0.12, z), (w + 0.08, 0.44, 0.12), COPPER, 0.02)

def star(x, y, z, r):
    for i in range(4):
        a = pi / 2 * i
        d, e = V((cos(a), 0, sin(a))), V((cos(a + pi / 4), 0, sin(a + pi / 4))) * 0.2
        f = V((cos(a - pi / 4), 0, sin(a - pi / 4))) * 0.2
        face("stars", [V((x, y, z)), V((x, y, z)) + f * r, V((x, y, z)) + d * r, V((x, y, z)) + e * r], "ffe08a", True)

def crown(w, z, h, size, deco=True, y=-0.1):
    slab("set", (0, y + 0.3, z + h / 2), (w, 0.7, h), RED, 0.06)
    slab("set", (0, y + 0.28, z), (w + 0.16, 0.84, 0.08), COPPER, 0.02)
    slab("set", (0, y + 0.28, z + h), (w + 0.12, 0.8, 0.07), COPPER, 0.02)
    with at(0, y - 0.18, z + h / 2 + 0.01):
        neon_sign("set", "QUESTS", size, power=12)
    if deco:
        for s in (-1, 1):
            star(s * w * 0.44, y - 0.07, z + h / 2, 0.17)
            star(s * w * 0.29, y - 0.07, z + h / 2, 0.11)
            for d, l in ((0.11, 0.22), (0, 0.32), (-0.11, 0.22)):
                box("stars", (s * w * 0.365, y - 0.07, z + h / 2 + d), (l, 0.02, 0.035), "ffc84a", raw=True)

def plaque(w, z, h, y=-0.42):
    """The streak's board."""
    slab("set", (0, y + 0.12, z + h / 2), (w, 0.24, h), "6a2a62", 0.02)
    face("plaque", [(-w / 2, y - 0.01, z), (w / 2, y - 0.01, z), (w / 2, y - 0.01, z + h), (-w / 2, y - 0.01, z + h)], ["4d1d55", "4d1d55", "742c69", "742c69"], True)
    for zz, col in ((z, "c9772e"), (z + h, "f3b452")):
        box("plaque", (0, y - 0.02, zz), (w + 0.06, 0.05, 0.045), col, raw=True)
    QUADS["streak"] = [here((a * w / 2, y, z + b * h)) for a, b in ((-1, 1), (1, 1), (1, 0), (-1, 0))]

def room(w=22, lamps=(-6.2, 6.2), high=9.5, lz=6.6):
    """The club at sunset: tall windows over the city, a red banquette and a chequered floor."""
    n, m = round(w / 0.75), 16
    grid("set", (-w / 2, -8, 0), (w, 0, 0), (0, 13, 0), n, 19, lambda p: lin("5a2a86") * (1.2 if (round(p.x / (w / n) - 0.5) + round(p.y / 0.6875)) % 2 else 0.8))
    face("sky", [(-w, 12, -1), (w, 12, -1), (w, 12, 4.6), (-w, 12, 4.6)], ["ff7a5e", "ff7a5e", "b8438c", "b8438c"], True)
    face("sky", [(-w, 12, 4.6), (w, 12, 4.6), (w, 12, 13), (-w, 12, 13)], ["b8438c", "b8438c", "3a2070", "3a2070"], True)
    x = -w * 0.72
    while x < w * 0.72:
        bw, bh = RNG.uniform(1.1, 1.9), RNG.uniform(3.2, 7.4)
        face("city", [(x, 11, -1), (x + bw, 11, -1), (x + bw, 11, bh), (x, 11, bh)], ["2a1c58", "2a1c58", "40286e", "40286e"], True)
        for a in range(3):
            for b in range(int(bh / 0.5)):
                if RNG.random() < 0.42:
                    box("windows", (x + bw * (a + 0.7) / 3.4, 10.95, 0.5 + b * 0.5), (0.17, 0.02, 0.22), RNG.choice(("ffd27a", "ffa84a", "ff7aa8", "8f8aff")), raw=True)
        x += bw + RNG.uniform(0.05, 0.3)
    box("set", (0, 5, 0.75), (w, 0.3, 1.5), "8a1f48")
    for i in range(round(w / 0.5)):
        box("set", (-w / 2 + i * 0.5, 4.8, 0.72), (0.42, 0.14, 1.3), "a82a55")
    box("set", (0, 4.85, 1.52), (w, 0.5, 0.1), "c9803a")
    for i in range(round(w / 2.2) + 1):
        px = -w / 2 + i * 2.2
        box("set", (px, 5, high / 2), (0.42, 0.5, high), "3a2068")
        box("set", (px + 0.24, 4.72, high / 2), (0.05, 0.05, high), "ff6a8a", raw=True)
    box("set", (0, 4.9, high), (w, 0.8, 0.5), DARK)
    for lx in lamps:
        with at(lx, 1.6, lz):
            tube("set", (0, 0, 0.3), (0, 0, 5), 0.02, col=DARK)
            loft("set", [ring((0, 0, d), r, None, 10) for d, r in ((-0.12, 0.52), (0.12, 0.38), (0.3, 0.12))], "c2506a", caps=(False, True))
            loft("lamps", [ring((0, 0, d), r, None, 10) for d, r in ((-0.16, 0.2), (-0.11, 0.48))], "ffe9a0", raw=True)
            glow("lamp_glow", (0, -0.6, -0.15), 1.5, 1.3, "ff9a3a", 0.4)
            lamp("POINT", (0, -0.3, -0.5), 55, "ffb060", 0.3)

def ropes(x0, y=-3.1, k=0.62):
    """A velvet rope at each side of the floor, and a plant behind it."""
    for s in (-1, 1):
        posts = [s * (x0 + 1.25 * i) for i in range(3)]
        for px in posts:
            loft("set", [ring((px, y, z * k), q * k, None, 10) for z, q in ((0, 0.2), (0.06, 0.18), (0.07, 0.045), (0.88, 0.04), (0.9, 0.09), (1.0, 0.1), (1.06, 0.03))], "f0b040")
        for a, b in zip(posts, posts[1:]):
            pts = [V((a + (b - a) * t, y, (0.84 - 1.2 * t * (1 - t)) * k)) for t in [i / 8 for i in range(9)]]
            for p, q in zip(pts, pts[1:]):
                tube("set", p, q, 0.035, col="d4204a")

def view(W, H, zc, D=18):
    global VIEW
    VIEW = (W, H, zc, D)
    camera("main", (0, 0, zc), (0.5, 0.5), 0, 0, D, math.degrees(2 * math.atan(H / 200 / D)), W / H)

def front(power=230, z=5, w=5):
    lamp("AREA", (0, -8, z + 1.5), power, "ffd0c8", w, aim=(0, 0, z - 1.5))

def wall():
    """Fifteen TVs: three large, then two rows of six. The room runs on past it for any window shape."""
    room(w=33, lamps=(-8.3, 8.3), high=11.6, lz=6.2)
    ropes(3.4)
    for s in (-1, 1):
        for x, y, k in ((6.95, -1.2, 1.15), (8.5, -0.3, 1.45), (10.4, 0.4, 1.2)):
            with at(s * x, y):
                plant("set", 11, k, tint="1f9a84")
        for x, look in ((9.45, dict(skin=4, top="2f8fd0", style="hat", arms="side")), (10.2, dict(skin=1, top="e8456a", style="bun", arms="side"))):
            with at(s * x, -1.4 + (x - 9.45), yaw=180 - s * 50, scale=1.12):
                person("set", sit=None, lean=0.0, **look)
        lamp("POINT", (s * 5, -2.5, 6.5), 90, "c070ff", 0.5)
        lamp("AREA", (s * 9, -6, 6), 190, "ffb8c8", 4, aim=(s * 9, 1, 1))
    top, W, BIG, SMALL = 6.96, 4.0, 1.9, 1.85
    for i, (hx, yaw, sx) in enumerate(((-W / 2, 15, -W / 2), (0, 0, 0), (W / 2, -15, W / 2))):
        with at(hx, 0, 0, yaw=yaw):
            slab("set", (sx, 0.2, top / 2), (W, 0.36, top), CABINET, 0.03)
            z = top - 0.12 - BIG
            screen("tv_%d" % i, sx, z, 3.74, BIG)
            for row in range(2):
                z -= 0.17 + SMALL
                for c in range(2):
                    screen("tv_%d" % (3 + row * 6 + i * 2 + c), sx + (-0.97, 0.97)[c], z, 1.8, SMALL)
            if i != 1:
                s = -1 if i == 0 else 1
                column(sx + s * (W / 2 + 0.1), 0.05, top + 0.28)
                slab("set", (sx, 0.12, top + 0.14), (W, 0.5, 0.28), RED, 0.04)
                slab("set", (sx, 0.1, top + 0.3), (W + 0.1, 0.58, 0.06), COPPER, 0.02)
                box("frames", (sx, -0.14, top + 0.14), (W - 0.5, 0.02, 0.045), "e0943c", raw=True)
            slab("set", (sx, 0.05, 0.1), (W + 0.05, 0.8, 0.2), COPPER, 0.03)
    crown(5.7, top + 0.02, 0.98, 0.72)
    plaque(9.6, 0.2, 0.54, -0.9)
    front(330)
    view(2200, 1100, 3.62)
    return ("6a4fc0", 0.62), 1.35

def room_only():
    """What shows behind the sign when the TVs hang in a tall cabinet."""
    room(w=33, lamps=(-7.6, -2.9, 2.9, 7.6), high=11.6, lz=5.3)
    front(200, 5, 8)
    view(2000, 720, 4.9)
    return ("7a5fd0", 0.95), 1.45

def crown_only():
    crown(1.86, 0, 0.72, 0.4, deco=False, y=0.1)
    front(60, 1, 3)
    view(300, 180, 0.36)
    return ("7a5fd0", 0.95), 1.5

SCENES = {"wall": wall, "room": room_only, "crown": crown_only}
ambient, exposure = SCENES[NAME]()
W, H, zc, D = VIEW
px = lambda p: [round(W / 2 + p.x * D / (p.y + D) * 100, 2), round(H / 2 - (p.z - zc) * D / (p.y + D) * 100, 2)]
(Path(OUT) / (NAME + "-quads.json")).write_text(json.dumps(dict(w=W, h=H, quads={k: [px(p) for p in q] for k, q in QUADS.items()})))
finish(NAME, OUT, ambient, exposure=exposure, samples=int(SAMPLES))
