"""A small unlit GLB writer, following art/club-scenes/kit.py's buffer layout.
Two cameras share the folded shapes. The clips stay in the GLB for ordinary Three.js playback.
"""

import json
from pathlib import Path
import struct
import subprocess
import numpy as np

TYPES = {1: "SCALAR", 2: "VEC2", 3: "VEC3", 4: "VEC4"}


def jpeg(pixels, quality):
    """Store a standard JPEG, keeping the saturated paper and foil edges at full chroma resolution."""
    h, w, d = pixels.shape
    assert d == 3 and (w, h) == (2048, 2048)
    return subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-f",
            "rawvideo",
            "-pixel_format",
            "rgb24",
            "-video_size",
            f"{w}x{h}",
            "-i",
            "pipe:0",
            "-frames:v",
            "1",
            "-vcodec",
            "mjpeg",
            "-pix_fmt",
            "yuvj444p",
            "-q:v",
            str(quality),
            "-f",
            "image2pipe",
            "pipe:1",
        ],
        input=np.ascontiguousarray(pixels, dtype=np.uint8).tobytes(),
        stdout=subprocess.PIPE,
        check=True,
    ).stdout


def matrix(node, transform):
    p, q, k = transform.decompose()
    node.update(translation=list(p), rotation=[q.x, q.y, q.z, q.w], scale=list(k))
    return node


class Model:
    def __init__(self):
        self.doc = {
            "asset": {"version": "2.0", "generator": "Word Poker / Winter pop-up book"},
            "extensionsUsed": ["KHR_materials_unlit"],
            "scene": 0,
            **{
                k: []
                for k in (
                    "scenes",
                    "nodes",
                    "meshes",
                    "materials",
                    "cameras",
                    "textures",
                    "images",
                    "accessors",
                    "bufferViews",
                    "animations",
                )
            },
        }
        self.bin = bytearray()
        self.triangles = 0
        self.clocks = {}
        self.assets = {}

    def add(self, kind, entry):
        self.doc[kind].append(entry)
        return len(self.doc[kind]) - 1

    def buffer(self, data, target=None):
        self.bin.extend(b"\0" * (-len(self.bin) % 4))
        view = dict(byteOffset=len(self.bin), buffer=0, byteLength=len(data))
        if target:
            view["target"] = target
        self.bin.extend(data)
        return self.add("bufferViews", view)

    def attribute(self, data, dtype="f", target=None, normalize=False, bounds=False):
        a = np.ascontiguousarray(data, dtype=dtype)
        assert np.isfinite(a).all() and len(a)
        n = 1 if a.ndim == 1 else a.shape[1]
        acc = dict(
            bufferView=self.buffer(a.tobytes(), target),
            type=TYPES[n],
            count=len(a),
            componentType={"f": 5126, "B": 5121, "H": 5123}[dtype],
        )
        if normalize:
            acc["normalized"] = True
        if bounds:
            acc["min"] = np.atleast_1d(a.min(0)).tolist()
            acc["max"] = np.atleast_1d(a.max(0)).tolist()
        return self.add("accessors", acc)

    def material(self, name, pixels=None, quality=2, alpha=False):
        pbr = dict(metallicFactor=0, roughnessFactor=1)
        if pixels is not None:
            raw = jpeg(pixels, quality)
            print("ATLAS", name, len(raw), flush=True)
            image = self.add("images", dict(name=name, mimeType="image/jpeg", bufferView=self.buffer(raw)))
            pbr["baseColorTexture"] = {"index": self.add("textures", dict(source=image))}
        m = dict(
            name=name, pbrMetallicRoughness=pbr, doubleSided=True, extensions={"KHR_materials_unlit": {}}
        )
        if alpha:
            m.update(alphaMode="BLEND", doubleSided=False)
        return self.add("materials", m)

    def mesh(self, name, material, verts, faces, uv=None, rgb=None, shapes=None):
        pts = np.asarray(verts, dtype="f")
        assert len(pts) < 65535
        idx = np.array(faces, dtype="H").ravel()
        assert idx.max() < len(pts) and len(idx) % 3 == 0
        self.triangles += len(idx) // 3
        attrs = {"POSITION": self.attribute(pts, target=34962, bounds=True)}
        if uv is not None:
            assert len(uv) == len(pts)
            attrs["TEXCOORD_0"] = self.attribute(np.rint(np.clip(uv, 0, 1) * 65535), "H", 34962, True)
        if rgb is not None:
            assert len(rgb) == len(pts)
            rgba = np.ones((len(pts), 4))
            rgba[:, : len(rgb[0])] = rgb
            attrs["COLOR_0"] = self.attribute(np.rint(np.clip(rgba, 0, 1) * 65535), "H", 34962, True)
        prim = dict(attributes=attrs, indices=self.attribute(idx, "H", 34963), material=material)
        mesh = dict(name=name, primitives=[prim])
        if shapes:
            prim["targets"] = [
                {"POSITION": self.attribute(np.array(target, dtype="f") - pts, target=34962, bounds=True)}
                for target in shapes.values()
            ]
            mesh["extras"] = {"targetNames": list(shapes)}
            mesh["weights"] = [0.0] * len(shapes)
        mesh_id = self.add("meshes", mesh)
        self.assets[name] = mesh_id
        return mesh_id

    def batch(self, name, material, data, uv=True):
        # One draw for all faces in a rigid assembly. Split only at UV or paint seams.
        tris = np.concatenate(data, axis=0)
        # Discard coincident corners on the folds before indexing.
        # Remove those faces before merging vertices. Morph targets keep their full topology.
        xyz = tris[:, :3].reshape(-1, 3, 3)
        area = np.linalg.norm(np.cross(xyz[:, 1] - xyz[:, 0], xyz[:, 2] - xyz[:, 0]), axis=1)
        tris = tris.reshape(-1, 3, tris.shape[1])[area > 1e-10].reshape(-1, tris.shape[1])
        vals, idx = np.unique(tris, axis=0, return_inverse=True)
        detail = vals[:, 3:]
        return self.mesh(
            name, material, vals[:, :3], idx, uv=detail if uv else None, rgb=None if uv else detail
        )

    def node(self, name, parent=None, transform=None, **props):
        n = dict(name=name, **props)
        if transform is not None:
            matrix(n, transform)
        i = self.add("nodes", n)
        if parent is not None:
            self.doc["nodes"][parent].setdefault("children", []).append(i)
        return i

    def track(self, clip, node, prop, times, values):
        if np.max(np.abs(np.asarray(values) - values[0])) < 1e-6:
            return
        key = tuple(times)
        if key not in self.clocks:
            self.clocks[key] = self.attribute(times, bounds=True)
        a = self.doc["animations"][clip]
        sampler = len(a["samplers"])
        out = np.array(values)
        if prop == "weights":
            out = out.ravel()
        if prop == "rotation":
            for i in range(1, len(out)):
                if np.dot(out[i], out[i - 1]) < 0:
                    out[i] *= -1
        a["samplers"].append(
            {"input": self.clocks[key], "output": self.attribute(out), "interpolation": "LINEAR"}
        )
        a["channels"].append(dict(sampler=sampler, target={"node": node, "path": prop}))

    def save(self, path):
        self.bin.extend(b"\0" * (-len(self.bin) % 4))
        self.doc["buffers"] = [{"byteLength": len(self.bin)}]
        desc = json.dumps(self.doc, separators=(",", ":"), allow_nan=False).encode()
        desc += b" " * (-len(desc) % 4)
        length = 28 + len(desc) + len(self.bin)
        print("OUTPUT", length, "bytes", self.triangles, "unique triangles", flush=True)
        assert self.triangles <= 40000 and length <= 4000000
        Path(path).write_bytes(
            struct.pack("<4sIIII", b"glTF", 2, length, len(desc), 0x4E4F534A)
            + desc
            + struct.pack("<II", len(self.bin), 0x004E4942)
            + self.bin
        )
