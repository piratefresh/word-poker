"""Small mesh builder for the Regular table. Points are in hundredths of a Blender unit."""

from contextlib import contextmanager
from functools import lru_cache
from math import cos, pi, radians, sin, sqrt, tau

import bpy
from mathutils import Euler, Matrix, Vector
from mathutils.bvhtree import BVHTree

WHITE = (1.0, 1.0, 1.0)
KEY = Vector((-0.55, -0.22, 0.85)).normalized()
EYE = Vector((0, -0.645, 0.764)).normalized()
HALF = (KEY + EYE).normalized()


@lru_cache(None)
def srgb(hexcode):
    def channel(a):
        x = int(a, 16) / 255
        return x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4

    return tuple(channel(hexcode[i : i + 2]) for i in (0, 2, 4))


def rgb(color):
    return srgb(color) if isinstance(color, str) else color


def mix(a, b, f):
    return tuple(x + (y - x) * f for x, y in zip(rgb(a), rgb(b)))


def shade(a, f):
    return tuple(x * f for x in rgb(a))


def tint(a, b):
    return tuple(x * y for x, y in zip(rgb(a), rgb(b)))


def transform(pos=(0, 0, 0), rot=(0, 0, 0), size=1):
    m = Matrix.Translation(pos) @ Euler(tuple(map(radians, rot))).to_matrix().to_4x4()
    return m @ Matrix.Diagonal((size, size, size, 1))


def map_uv(rect, u, v):
    x, y, w, h = rect
    return x + u * w, y + v * h


def lit(col, n, spec=0, hardness=22):
    """Warm key, violet bounce in the shadows and a blue studio strip at the right."""
    lambert = max(0.0, n.dot(KEY))
    occlusion = 0.93 + min(0, n.z) * 0.39
    c = tint(col, mix((0.47, 0.39, 0.46), (1, 0.995, 0.96), lambert**0.72))
    c = shade(c, occlusion)
    rim = max(0, n.x * 0.85 + n.z * 0.41 - n.y * 0.34) ** 12
    gloss = max(0, n.dot(HALF)) ** hardness
    return mix(mix(c, "c5e3ff", spec * 0.46 * rim), "fff9cd", spec * gloss)


class Mesh:
    def __init__(self, name, surface="Enamel"):
        self.name, self.surface = name, surface
        # Plain faces sample a white swatch on the same sheet as their neighbours.
        self.blank = (1760, 192) if surface == "Walnut" else (1550, 1800)
        self.points, self.faces, self.uv, self.colors = [], [], [], []
        self.matrix = Matrix.Identity(4)

    @contextmanager
    def local(self, *args, **kwargs):
        before = self.matrix
        self.matrix = before @ transform(*args, **kwargs)
        try:
            yield
        finally:
            self.matrix = before

    def vert(self, point, color=WHITE, uv=None, alpha=1):
        if uv is None:
            uv = self.blank
        self.points.append(tuple((self.matrix @ Vector(point)) * 0.01))
        self.colors.append((*rgb(color), alpha))
        self.uv.append((uv[0] / 2048, 1 - uv[1] / 2048))
        return len(self.points) - 1

    def face(self, *indices):
        self.faces.append(indices)

    def join(self, a, b, close=True):
        count = len(a)
        assert count == len(b)
        for i in range(int(not close), count):
            self.face(a[i - 1], a[i], b[i], b[i - 1])

    def fan(self, row, centre=None, down=False):
        if centre is None:
            self.faces.append(tuple(reversed(row)) if down else tuple(row))
        else:
            for i, v in enumerate(row):
                if down:
                    self.face(v, row[i - 1], centre)
                else:
                    self.face(row[i - 1], v, centre)

    def finish(self):
        m = bpy.data.meshes.new(self.name)
        m.from_pydata(self.points, [], self.faces)
        m.update()
        m.materials.append(bpy.data.materials[self.surface])
        m.color_attributes.new(name="Light", type="FLOAT_COLOR", domain="POINT")
        m.color_attributes["Light"].data.foreach_set("color", [x for c in self.colors for x in c])
        if self.surface != "Glass":
            uv = m.uv_layers.new(name="Atlas")
            uv.data.foreach_set("uv", [x for loop in m.loops for x in self.uv[loop.vertex_index]])
        return m

    def normal(self, x, y, z):
        return (self.matrix.to_3x3() @ Vector((x, y, z))).normalized()

    def lathe(self, rings, steps=32, spec=0.2, rect=None, start=pi / 2):
        """Ring tuples are radius, height, paint, optional opacity. Turn from foot to lip."""
        prev = None
        for j, (r, z, color, *other) in enumerate(rings):
            ar, az = rings[max(j - 1, 0)][:2]
            br, bz = rings[min(j + 1, len(rings) - 1)][:2]
            row = []
            for i in range(steps + int(bool(rect))):
                u = i / steps
                a = start + u * tau
                x, y = cos(a), sin(a)
                n = self.normal(x * (bz - az), y * (bz - az), ar - br)
                c = color(a) if callable(color) else lit(color, n, spec)
                uv = map_uv(rect, u, 1 - j / (len(rings) - 1)) if rect else None
                row.append(self.vert((r * x, r * y, z), c, uv, *other))
            if prev is not None:
                self.join(prev, row, not rect)
            prev = row
        return row

    def disc(self, r, z, color=WHITE, rect=None, count=32, down=False, alpha=1):
        row = []
        for i in range(count):
            a = tau * i / count + pi / 2
            x, y = cos(a), sin(a)
            uv = map_uv(rect, 0.5 + x * 0.5, 0.5 - y * 0.5) if rect else None
            row.append(self.vert((x * r, y * r, z), color, uv, alpha))
        self.fan(row, down=down)

    def drop(self, centre, scales, color, spec=0.6, steps=8, levels=5, alpha=1):
        x, y, z = centre
        rx, ry, rz = scales
        low = self.vert((x, y, z - rz), shade(color, 0.56), alpha=alpha)
        prev = None
        for j in range(1, levels):
            el = pi * (j / levels - 0.5)
            row = []
            for i in range(steps):
                a = tau * i / steps
                dx, dy, dz = cos(el) * cos(a), cos(el) * sin(a), sin(el)
                n = self.normal(dx / rx, dy / ry, dz / rz)
                c = lit(color, n, spec, 12)
                row.append(self.vert((x + rx * dx, y + ry * dy, z + rz * dz), c, alpha=alpha))
            if prev is None:
                self.fan(row, low, True)
            else:
                self.join(prev, row)
            prev = row
        self.fan(prev, self.vert((x, y, z + rz), color, alpha=alpha))


def occlude(mesh, samples=48, radius=0.15):
    """Short visibility rays tint recesses but leave the bright edges intact."""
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
            dist = bvh.ray_cast(start, d, radius)[3]
            vis += k * (1 if dist is None else min(1, dist / radius) ** 0.65)
        strength = 1 - vis / total if total else 0
        c = light[vertex.index].color
        for j, t in enumerate((0.75, 0.88, 0.86)):
            c[j] *= 1 - strength * t


def fade_disc(m, x, y, rx, ry, z, stops, steps=28):
    """Soft contact and bounce light. All the sprites lie on the surface receiving light."""
    prev = None
    for r, c, alpha in stops:
        if r == 0:
            prev = m.vert((x, y, z), c, alpha=alpha)
            continue
        row = [
            m.vert(
                (x + cos(tau * i / steps) * rx * r, y + sin(tau * i / steps) * ry * r, z),
                c,
                alpha=alpha,
            )
            for i in range(steps)
        ]
        if isinstance(prev, int):
            m.fan(row, prev)
        elif prev:
            m.join(row, prev)
        prev = row


def shadow(m, x, y, rx, ry, opacity=0.8, z=0.15, cast=1):
    for i in (0, 1):
        r = [1.48, 1.08][i]
        dx, dy = (0, 0) if i else (0.31 * rx * cast, -0.09 * ry * cast)
        a = opacity * (0.84 if i else 0.62)
        fade_disc(
            m,
            x + dx,
            y + dy,
            rx * r,
            ry * r,
            z + i * 0.05,
            [(0, "120813", a), (0.58, "140b15", a * 0.96), (0.8, "180916", a * 0.65), (1, "24111d", 0)],
        )
