"""Furniture built around two fixed game cameras. Texture space follows the wood and cloth."""

from math import cos, exp, hypot, pi, radians, sin
from random import Random

import bpy
from mathutils import Matrix, Vector
from mesh import WHITE, Mesh, map_uv, shade


def clamp(x):
    return min(1, max(0, x))


class Table:
    def __init__(self, scene, wide):
        self.scene = scene
        self.wide = wide
        self.w, self.h = (844, 390) if wide else (390, 844)
        self.name = "Wide" if wide else "Tall"
        self.f = 2370 if wide else 2590
        self.angle = radians(33 if wide else 32)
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
        self.mat = (69, 19, 706, 355, 30) if wide else (26, 77, 338, 643, 26)

    def point(self, x, y, z=0):
        ray = self.rotation @ Vector((x - self.w / 2, self.h / 2 - y, -self.f))
        return self.eye + ray * ((z - self.eye.z) / ray.z)

    def screen(self, p):
        view = self.rotation.transposed() @ (Vector(p) - self.eye)
        return self.w / 2 - view.x * self.f / view.z, self.h / 2 + view.y * self.f / view.z

    def lamp(self, point):
        x, y = self.screen(point)
        x, y = x / self.w - 0.5, y / self.h - 0.5
        # Broad window light across the middle, with a warmer band on the
        # leading right edge. The distant boards fall off into the room.
        d = y + 0.39 * x - 0.12
        beam = exp(-(((d - 0.04) * 5.6) ** 2)) * (0.6 + 0.33 * x)
        rim = exp(-(((y - 0.44) * 10) ** 2) - ((x - 0.25) * 2.8) ** 2)
        fall = clamp((0.58 + y) * 2.45)
        value = 0.26 + 0.32 * fall - 0.31 * (x * x + y * y) + beam + rim * 0.13
        return (
            min(1, max(0.105, value)),
            min(1, max(0.09, value * 0.88 + beam * 0.2)),
            max(0.16, value * 0.89),
        )

    def boards(self):
        m = Mesh(self.name + " • walnut", "Walnut")
        rng = Random(5304)
        length = 723 if self.wide else 435
        strips = 8 if self.wide else 11
        # At least two extra boards beyond either cut for the inspection camera.
        for i in range(-strips, strips + 1):
            width = 75 if not self.wide else 65
            y = i * width + 9
            # The four near strips continue the worn green wash across the joins.
            if self.wide:
                j = min(3, -i) if i <= 0 else 4 + i % 4
            else:
                j = min(3, -i - 3) if i <= -3 else 4 + (i + 2) % 4
            v0 = 128 * j + 5
            offset = rng.uniform(-4, 4)
            value = rng.uniform(0.87, 1.0)

            def edge(t):
                return sin(t / 32) * 0.45 + sin(t / 112) * 0.93

            rows = []
            for k, (a, b, light) in enumerate(
                [
                    (-0.495, -10, 0.19),
                    (-0.495, -2.25, 0.34),
                    (-0.469, -0.18, 0.89),
                    (0.455, 0.1, 1),
                    (0.492, -2.1, 0.43),
                    (0.492, -10, 0.17),
                ]
            ):
                row = []
                dx = 18 if self.wide else 12
                # Two broad segments at each end carry the grain beyond the
                # play frame, out to the corners of the close-up orbit.
                for col in [-dx * 0.65, -dx * 0.27, *range(dx + 1), dx * 1.27, dx * 1.65]:
                    u = col / dx
                    px = (2 * u - 1) * length
                    py = y + a * width + edge(px + y * 2) + 0.66 * sin(0.02 * px + i) + px * 0.025
                    p = (px, py, b + 0.17 * sin(0.04 * px + i) + offset * 0.09)
                    c = shade(self.lamp(p), light * value)
                    tex = 1 - abs(1 - u % 2)
                    row.append(m.vert(p, c, (7 + tex * 2034, v0 + (0.5 - a) * 118)))
                if rows:
                    m.join(rows[-1], row, False)
                rows.append(row)
            m.fan([r[0] for r in rows])
            m.fan([r[-1] for r in rows], down=True)
            m.face(rows[0][0], rows[-1][0], rows[-1][-1], rows[0][-1])
        length *= 2.30
        # A darker support under the planks keeps the gaps solid at oblique angles.
        m.face(
            *[
                m.vert((x, y, -10.5), (0.02, 0.02, 0.04), (50, 110))
                for x, y in [(-length, -920), (length, -920), (length, 920), (-length, 920)]
            ]
        )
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
        x, y, w, h, r = self.mat
        a = radians(-1.5)
        dx, dy = u - w / 2, v - h / 2
        # Keep some perspective on the long edges without moving the controls.
        taper = 0.96 + 0.08 * v / h if not self.wide else 0.975 + 0.05 * v / h
        return self.point(
            x + w / 2 + dx * cos(a) * taper - dy * sin(a), y + h / 2 + dx * sin(a) + dy * cos(a), z
        )

    def cloth(self):
        m = Mesh(self.name + " • baize", "Walnut")
        _, _, w, h, _ = self.mat

        def vertex(u, v, z, k):
            tu, tv = u / w, v / h
            xy = (tu, tv) if self.wide else (tv, 1 - tu)
            uv = map_uv((3, 1027, 2042, 1018), *xy)
            light = (
                0.9
                - 0.2 * exp(-((tu - 0.525) ** 2 / 0.071 + (tv - 0.482) ** 2 / 0.082))
                - 0.19 * max(0, 0.49 - tv)
            )
            light += 0.108 * exp(-((tu - 0.74) ** 2 / 0.122 + (tv - 0.23) ** 2 / 0.065))
            light -= 0.19 * exp(-((tu - 0.88) ** 2 / 0.05 + (tv - 0.08) ** 2 / 0.027))
            return m.vert(self.mat_point(u, v, z), shade(k, min(1, light)), uv)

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
