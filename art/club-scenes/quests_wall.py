"""Quests TV wall: the curved wall of TVs, the wide billboard, and their phone versions.
python art/club-scenes/quests_wall.py -- <output directory> [samples] wall|board|wall-phone|wall-list|board-phone|board-list
One unit is 100 CSS px at y = 0, so the page can lay live text over every screen.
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

def bulb(x, y, z, k, r=0.05):
    """Every third bulb shares a layer, so the page can dim one set at a time and the light runs."""
    c = V((x, y - 0.06, z + r))
    for e, col, d in ((r * 1.25, "ff9a3a", 0), (r, "ffcf5a", 0.004), (r * 0.6, "fff4c4", 0.008)):
        face("bulbs_%d" % (k % 3), [c + V((e * cos(TAU * i / 12), -d, e * sin(TAU * i / 12))) for i in range(12)], col, True)
    glow("bulbs_%d_glow" % (k % 3), (x, y - 0.07, z + r), 0.17, 0.17, "ff9a2a", 0.34, n=8)

def column(x, z0, z1, y=-0.05, w=0.2):
    slab("set", (x, y + 0.14, (z0 + z1) / 2), (w, 0.34, z1 - z0), "6a1838", 0.03)
    n = round((z1 - z0) / 0.27)
    for k in range(n):
        bulb(x, y - 0.06, z0 + 0.1 + k * (z1 - z0 - 0.2) / (n - 1) - 0.05, k)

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
                for k in range(13):
                    bulb(sx + (k - 6) * 0.3, -0.18, top + 0.09, k)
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
    for k in range(7):
        bulb((k - 3) * 0.28, -0.32, 0.0, k, 0.035)
    front(60, 1, 3)
    view(300, 180, 0.36)
    return ("7a5fd0", 0.95), 1.5

def bulbs_only():
    """One bulb of the cabinet's side strip, to repeat down the page."""
    face("strip", [(-0.1, 0.1, -0.5), (0.1, 0.1, -0.5), (0.1, 0.1, 0.5), (-0.1, 0.1, 0.5)], "4c1434", True)
    for k in range(-2, 3):
        bulb(0, 0, k * 0.27 - 0.05, 0)
    box("set", (0, 0.3, 0), (0.01, 0.01, 0.01), DARK)
    view(20, 27, 0)
    return ("7a5fd0", 0.95), 1.5

def arc(R, half, z0, z1, n, zfront=-0.05):
    """The wide curved screen. Its two ends come towards the player."""
    pt = lambda a, z: V((R * sin(a), zfront - R * (1 - cos(a)), z))
    As = [-half + 2 * half * i / n for i in range(n + 1)]
    f = 0.09
    for a, b in zip(As, As[1:]):
        face("screen", [pt(a, z0), pt(b, z0), pt(b, z1), pt(a, z1)], ["1c1240", "1c1240", "33205e", "33205e"], True)
        for lo, hi, col, d in ((z0 - f, z0, "f3b452", 0.12), (z1, z1 + f, COPPER, 0.12), (z0 - 0.34, z0 - f, "6a1838", 0.07), (z1 + f, z1 + 0.34, "6a1838", 0.07), (z0 - 0.4, z0 - 0.34, COPPER, 0.14), (z1 + 0.34, z1 + 0.4, COPPER, 0.14)):
            o = V((0, -d, 0)); back = V((0, 0.3, 0))
            A, B, C, E = pt(a, lo), pt(b, lo), pt(b, hi), pt(a, hi)
            face("set", [A + o, B + o, C + o, E + o], col, jitter=0.01)
            face("set", [E + o, C + o, C + back, E + back], col, jitter=0.01)
            face("set", [A + back, B + back, B + o, A + o], col, jitter=0.01)
        face("set", [pt(b, z0 - 0.4) + V((0, 0.3, 0)), pt(a, z0 - 0.4) + V((0, 0.3, 0)), pt(a, z1 + 0.4) + V((0, 0.3, 0)), pt(b, z1 + 0.4) + V((0, 0.3, 0))], CABINET)
    for s in (-1, 1):
        p = pt(s * half, 0)
        slab("set", (p.x + s * 0.05, p.y, (z0 + z1) / 2), (0.14, 0.36, z1 - z0 + 0.84), COPPER, 0.03)
    k, m = 0, round(2 * half * R / 0.3)
    for i in range(m):
        a = -half + 2 * half * (i + 0.5) / m
        for z in (z0 - 0.215, z1 + 0.215):
            p = pt(a, z)
            bulb(p.x, p.y - 0.11, z - 0.05, i)
    QUADS["board"] = [pt(a, z1) for a in As] + [pt(a, z0) for a in As[::-1]]

def board():
    room(lamps=(-6.9, 6.9), lz=7.9)
    arc(15, 0.445, 3.92, 6.72, 28)
    slab("set", (0, 0.5, 1.9), (13.1, 0.5, 3.8), CABINET, 0.04)
    crown(5.7, 7.08, 0.92, 0.66)
    plaque(10.4, 2.98, 0.5, -0.3)
    for r, n, z in ((0, 8, 1.72), (1, 7, 0.42)):
        for k in range(n):
            with at(0, 0.24):
                screen("tv_%d" % (r * 8 + k), (k - (n - 1) / 2) * 1.63, z, 1.48, 1.12)
    slab("set", (0, 0.2, 0.1), (13.2, 1.0, 0.2), COPPER, 0.03)
    for s in (-1, 1):
        column(s * 6.62, 0.2, 2.98, y=0.16)
        with at(s * 6.95, -0.9):
            plant("set", 11, 1.15, tint="1f9a84")
        lamp("POINT", (s * 5, -3, 6.5), 90, "c070ff", 0.5)
    ropes(3.4)
    front(330)
    view(1440, 900, 3.6)
    return ("6a4fc0", 0.62), 1.35

def wall_phone():
    room(w=12, lamps=(-1.62, 1.62), lz=8.75, high=11)
    with at(0, 0, 8.3):
        crown(1.86, 0.84, 0.72, 0.4, deco=False, y=0.1)
        for k in range(7):
            bulb((k - 3) * 0.28, -0.32, 0.86, k, 0.035)
        plaque(3.72, 0.02, 0.72, -0.1)
    front(60, 9, 3)
    view(390, 168, 9.1)
    return ("7a5fd0", 0.95), 1.5

def listing(rows, first):
    """A tall cabinet that scrolls with its TVs: an optional large screen, then pairs."""
    def run():
        z, W = 0.0, 3.9
        H = (first + 0.17 if first else 0) + sum(h + 0.17 for h in rows) + 0.2
        grid("set", (-W / 2 - 0.2, 0.06, -H - 0.3), (W + 0.4, 0, 0), (0, 0, H + 0.6), 8, round(H / 0.5), CABINET)
        z = -0.13
        if first:
            z -= first
            screen("t_0", 0, z, 3.42, first)
            z -= 0.17
        i = 1 if first else 0
        for h in rows:
            z -= h
            for x in (-0.875, 0.875):
                screen("t_%d" % i, x, z, 1.67, h)
                i += 1
            z -= 0.17
        for s in (-1, 1):
            column(s * 1.86, -H - 0.1, 0.1, y=-0.05, w=0.17)
        for k in range(max(2, round(H / 2.2))):
            lamp("AREA", (0, -5, -1 - k * 2.2), 85, "ffd0c8", 2.5, aim=(0, 0, -1.3 - k * 2.2))
        view(390, round(H * 100), -H / 2, 40)
        return ("6a4fc0", 0.62), 1.35
    return run

def board_phone():
    room(w=12, lamps=(-1.62, 1.62), lz=8.7, high=11)
    arc(3.6, 0.49, 6.3, 8.44, 20)
    with at(0, 0, 4.9):
        crown(1.86, 4.0, 0.72, 0.4, deco=False, y=-0.02)
        plaque(3.72, 0.2, 0.72, -0.16)
    front(150, 7.5, 3)
    view(390, 460, 7.32, 14)
    return ("7a5fd0", 0.9), 1.45

SCENES = {"wall": wall, "room": room_only, "crown": crown_only, "bulbs": bulbs_only, "board": board, "wall-phone": wall_phone, "wall-list": listing([1.92] * 7, 2.06), "board-phone": board_phone, "board-list": listing([1.02] * 8, 0)}
ambient, exposure = SCENES[NAME]()
W, H, zc, D = VIEW
px = lambda p: [round(W / 2 + p.x * D / (p.y + D) * 100, 2), round(H / 2 - (p.z - zc) * D / (p.y + D) * 100, 2)]
(Path(OUT) / (NAME + "-quads.json")).write_text(json.dumps(dict(w=W, h=H, quads={k: [px(p) for p in q] for k, q in QUADS.items()})))
finish(NAME, OUT, ambient, exposure=exposure, samples=int(SAMPLES))
