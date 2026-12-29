import {
  AdditiveBlending, BoxGeometry, type BufferGeometry, Color, DoubleSide, DynamicDrawUsage,
  Float32BufferAttribute, Group, InstancedMesh, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry,
  Points, Shape, ShapeGeometry, Vector3,
} from "three";

/** Bake the falloff into a small grid. No extra images to decode before the shot. */
export function glow(parent: Object3D, color: string, width: number, height: number) {
  const geometry = new PlaneGeometry(width, height, 20, 20);
  const uv = geometry.getAttribute("uv");
  const light = [];
  for (let i = 0; i < uv.count; i++) {
    const d = Math.hypot(uv.getX(i) - 0.5, uv.getY(i) - 0.5) * 2;
    light.push(1, 1, 1, Math.max(0, 1 - d * d) ** 2.6);
  }
  geometry.setAttribute("color", new Float32BufferAttribute(light, 4));
  const mesh = new Mesh(geometry, new MeshBasicMaterial({
    color, vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false,
  }));
  parent.add(mesh);
  return mesh;
}

export function sparkle(parent: Object3D, color: string) {
  const shape = new Shape();
  shape.moveTo(0, 1);
  for (let i = 1; i <= 8; i++) {
    const a = i * Math.PI / 4;
    const r = i % 2 ? 0.237 : 1;
    shape.lineTo(Math.sin(a) * r, Math.cos(a) * r);
  }
  const mesh = new Mesh(new ShapeGeometry(shape), new MeshBasicMaterial({
    color, side: DoubleSide, transparent: true, blending: AdditiveBlending, depthWrite: false,
  }));
  parent.add(mesh);
  return mesh;
}

/** One draw per kind of flying debris, independent of the number of sparks. */
export function particles<T>(
  parent: Group,
  geometry: BufferGeometry,
  palette: string[],
  pieces: T[],
  pose: (piece: T, at: Object3D, seconds: number) => boolean,
) {
  // Vary the faces of the tumbling bricks under the same unlit material as the city.
  if (geometry instanceof BoxGeometry) {
    const normals = geometry.getAttribute("normal");
    const shades = [];
    for (let i = 0; i < normals.count; i++) {
      const value = 0.78 + normals.getY(i) * 0.51 - normals.getX(i) * 0.35 + normals.getZ(i) * 0.18;
      shades.push(value, value, value);
    }
    geometry.setAttribute("color", new Float32BufferAttribute(shades, 3));
  }
  const material = new MeshBasicMaterial({ vertexColors: geometry.hasAttribute("color") });
  const mesh = new InstancedMesh(geometry, material, pieces.length);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = false;
  const colors = palette.map((hex) => new Color(hex));
  const at = new Object3D();
  parent.add(mesh);
  return (seconds: number) => {
    mesh.count = 0;
    for (let i = 0; i < pieces.length; i++) {
      if (!pose(pieces[i], at, seconds)) continue;
      at.updateMatrix();
      mesh.setColorAt(mesh.count, colors[i % colors.length]);
      mesh.setMatrixAt(mesh.count++, at.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  };
}

export type Block = [x: number, y: number, z: number, width: number, height: number, depth: number, color: string];

/** Bundle stationary trim and beams by material. */
export function blocks(parent: Group, parts: Block[]) {
  const mesh = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), parts.length);
  const at = new Object3D();
  parts.forEach(([x, y, z, w, h, d, color], i) => {
    at.position.set(x, y, z);
    at.scale.set(w, h, d);
    at.updateMatrix();
    mesh.setMatrixAt(i, at.matrix);
    mesh.setColorAt(i, new Color(color));
  });
  parent.add(mesh);
}

/** The one mesh a named layer of the authored GLB holds, with its triangle indices. */
export function indexedMesh(layer: Object3D | undefined, name: string) {
  const mesh = layer?.children[0];
  const index = mesh instanceof Mesh ? (mesh as Mesh<BufferGeometry>).geometry.getIndex() : null;
  if (!layer || !(mesh instanceof Mesh) || !index) throw new Error(`The Store model has no indexed "${name}" mesh.`);
  // `instanceof` leaves the geometry untyped, and every three mesh has a BufferGeometry.
  return { layer, mesh: mesh as Mesh<BufferGeometry>, index };
}

/** A movable part of a baked mesh. Ranges are [first triangle, end triangle) in the authored GLB.
 * Use a parent pivot so even quantized vertices stay in their original coordinate system. */
export function pivotPart(source: Mesh, pivot: Vector3, ...ranges: [number, number][]) {
  const index = source.geometry.getIndex();
  if (!index) throw new Error("Missing model indices");
  const triangles: number[] = [];
  for (const [first, end] of ranges) {
    if (end * 3 > index.count) throw new Error("The model no longer matches its pivots");
    for (let i = first * 3; i < end * 3; i++) triangles.push(index.getX(i));
  }
  const geometry = source.geometry.clone();
  geometry.setIndex(triangles);
  const part = new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true }));
  part.scale.copy(source.scale);
  part.position.copy(pivot).negate();
  const joint = new Group();
  joint.position.copy(pivot);
  joint.add(part);
  return { joint, geometry, triangles, material: part.material };
}

/** Only traverse temporary effects. The club, its machine and the original street live on. */
export function disposeArt(root: Group) {
  root.removeFromParent();
  root.traverse((part) => {
    if (part instanceof Mesh || part instanceof Points) {
      part.geometry.dispose();
      part.material.dispose();
      if (part instanceof InstancedMesh) part.dispose();
    }
  });
}
