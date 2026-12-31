"""Furniture built around two fixed game cameras. Texture space follows the wood and cloth."""

from math import atan2, cos, exp, hypot, pi, radians, sin, tan
from random import Random

import bpy
from mathutils import Matrix, Vector
from mesh import WHITE, Mesh, fade_disc, map_uv, shade, tint


class Table:
    def __init__(self, scene, wide):
        self.scene = scene
        self.wide = wide
        self.w, self.h = (844, 390) if wide else (390, 844)
        self.name = "Wide" if wide else "Tall"
        # Pull up a chair. Match the two lenses and camera distances in the blockout.
        up, back, fov = (12.2, 12.05, 27) if wide else (9.0, 8.85, 41)
        self.f = self.h / (2 * tan(radians(fov / 2)))
        self.unit = self.f / hypot(up, back)
        self.angle = atan2(back, up)
        self.rotation = Matrix.Rotation(self.angle, 3, "X")
        self.eye = self.rotation @ Vector((0, 0, self.f))
        data = bpy.data.cameras.new(self.name)
        data.sensor_fit = "VERTICAL"
        data.sensor_height = 24.0
        data.lens = self.f * 24 / self.h
        data.clip_start, data.clip_end = 0.1, 90.0
        cam = bpy.data.objects.new(self.name + "Camera", data)
        scene.collection.objects.link(cam)
        cam.location = self.eye * 0.01
        cam.rotation_euler.x = self.angle
        scene.camera = cam
        scene.render.resolution_x, scene.render.resolution_y = 2 * self.w, 2 * self.h
        scene.render.resolution_percentage = 100
        self.half = self.unit * (8.2 if wide else 2.95)
        self.edge = self.unit * (4.35 if wide else 4.85)
        w, d, radius, centre = (13.4, 8.2, 0.55, -0.2) if wide else (4.3, 8.3, 0.5, 0.25)
        self.mat = tuple(self.unit * v for v in (-w / 2, centre + d / 2, w, d, radius))

    def point(self, x, y, z=0):
        ray = self.rotation @ Vector((x - self.w / 2, self.h / 2 - y, -self.f))
        return self.eye + ray * ((z - self.eye.z) / ray.z)

    def boards(self):
        m = Mesh(self.name + " • walnut", "Walnut")
        # End the planks at the far rail. The small bevels pick up the window light.
        count = 13 if self.wide else 15
        step = self.unit * 11 / count
        for i in range(count):
            v0 = 128 * (4 + i % 4)
            prev = None
            for v, z, light in [(0, -2, 0.28), (0.04, 0, 1), (0.96, 0, 0.86), (1, -2, 0.18)]:
                row = []
                for col in range(13):
                    u = col / 12
                    x = (2 * u - 1) * self.half
                    y = self.edge - (i + v) * step + sin(x * 0.021 + i) * 0.68
                    side = exp(-((u - 0.94) * 8) ** 2 - ((i - 4) / 3) ** 2)
                    value = 0.26 + 0.52 * side + 0.06 * sin(i * 3.2 + u * 7)
                    uv = (6 + 2036 * (u if i % 2 else 1 - u), v0 + 5 + v * 118)
                    row.append(m.vert((x, y, z), shade((value, value, 0.32), light), uv))
                if prev:
                    m.join(prev, row, False)
                prev = row
        return m.finish()

    def contour(self, inset=0):
        x, y, w, h, r = self.mat
        corners = [(w - r, h - r), (r, h - r), (r, r), (w - r, r)]
        result = []
        for i, (a, b) in enumerate(corners):
            for k in range(7):
                t = (i + k / 6) * pi / 2
                result.append((a + (r - inset) * cos(t), b + (r - inset) * sin(t)))
            aa, bb = corners[(i + 1) % 4]
            count = 8 if hypot(aa - a, bb - b) > 400 else 5
            for k in range(1, count):
                result.append(
                    (
                        a + (aa - a) * k / count + (r - inset) * cos(t),
                        b + (bb - b) * k / count + (r - inset) * sin(t),
                    )
                )
        return result

    def mat_point(self, u, v, z=0):
        x, y, _, _, _ = self.mat
        return x + u, y - v, z

    def cloth(self):
        m = Mesh(self.name + " • baize", "Walnut")
        _, _, w, h, _ = self.mat

        def vertex(u, v, z, k):
            tu, tv = u / w, v / h
            uv = map_uv((3, 1027, 2042, 1018), tu, tv)
            # A little violet in the shadows under the seats, warm near the window.
            light = 0.71 + 0.28 * tu - 0.31 * exp(-((tv / 0.11) ** 2))
            return m.vert(self.mat_point(u, v, z), tint(k, (light, light, 0.69)), uv)

        prev = None
        # The torn edge is painted. The hem below it stays dark and thin.
        for d, z, col in [
            (0, 0.45, (0.14, 0.09, 0.12)),
            (0, 3.6, (0.42, 0.36, 0.38)),
            (1.6, 5.5, (0.86, 0.84, 0.8)),
            (6, 6, WHITE),
        ]:
            row = [vertex(u, v, z, col) for u, v in self.contour(d)]
            if prev:
                m.join(row, prev)
            prev = row
        for t in [0.86, 0.67, 0.49, 0.31, 0.13]:
            row = [
                vertex(w / 2 + (u - w / 2) * t, h / 2 + (v - h / 2) * t, 6, WHITE)
                for u, v in self.contour(6)
            ]
            m.join(row, prev)
            prev = row
        m.fan(prev, vertex(w / 2, h / 2, 6, WHITE), down=True)
        return m.finish()

    def daylight(self, m):
        """One shaft of window light, with soft edges. Keep it below any game pieces."""
        def band(rows):
            prev = None
            for left, right, alpha in rows:
                row = [
                    m.vert(self.point(x, y, 6.1), "080712", alpha=alpha)
                    for x, y in [(0, left), (self.w, right)]
                ]
                if prev:
                    m.join(row, prev, False)
                prev = row

        # Left and right screen heights of each shadow, with an eight-point penumbra.
        if self.wide:
            band([(526, 248, 0), (534, 256, 0.32), (540, 540, 0.32)])
        else:
            band([(176, 176, 0.32), (368, 193, 0.32), (376, 201, 0)])
            band([(644, 498, 0), (652, 506, 0.32), (self.h, self.h, 0.32)])
        x, y = (656, 219) if self.wide else (321, 469)
        centre = self.point(x, y, 6.2)
        fade_disc(m, *centre[:2], 172, 184, 6.2,
                  [(0, "c8aa45", 0.16), (0.45, "c8aa45", 0.09), (1, "c8aa45", 0)])

    def fringe(self, m):
        """Loose fibres past the hem. They share the contact shadow's draw call."""
        _, _, w, h, _ = self.mat
        rng = Random(411)
        line = self.contour(3)
        for i, (u, v) in enumerate(line):
            uu, vv = line[(i + 1) % len(line)]
            length = hypot(uu - u, vv - v)
            tx, ty = (uu - u) / length, (vv - v) / length
            # Even spacing. The contour itself bunches its points in the corners.
            for _ in range(int(length / 13 + rng.random())):
                k = rng.random() * length
                a, b = u + tx * k, v + ty * k
                reach = rng.uniform(5, 8) if rng.random() < 0.8 else rng.uniform(10, 15)
                lean = rng.uniform(-0.8, 0.8) * reach
                color = rng.choice(["4b6b45", "6d8653", "8f9a62", "35543f"])
                alpha = rng.uniform(0.6, 0.95)
                m.face(
                    m.vert(self.mat_point(a + tx * 0.45, b + ty * 0.45, 6.05), color, alpha=alpha),
                    m.vert(
                        self.mat_point(a + ty * reach + tx * lean, b - tx * reach + ty * lean, 3),
                        color,
                        alpha=alpha * 0.55,
                    ),
                    m.vert(self.mat_point(a - tx * 0.45, b - ty * 0.45, 6.05), color, alpha=alpha),
                )

    def seam_shadow(self, m):
        prev = None
        for d, y, a in [(22, 6, 0), (13, 4, 0.19), (6, 2, 0.47), (2, 1, 0.66), (-3, 1, 0.85)]:
            row = [
                m.vert(self.mat_point(u, v + y, 0.92), "0f0411", alpha=a) for u, v in self.contour(-d)
            ]
            if prev:
                m.join(row, prev)
            prev = row
