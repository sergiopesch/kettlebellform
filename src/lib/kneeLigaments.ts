import * as T from "three";
import data from "../data/cruciates.json";
import type { AtlasPart, decodeAtlas } from "./atlas";

type Side = "L" | "R";
type Atlas = ReturnType<typeof decodeAtlas>;
const { width, scale } = data;
const label = (name: string, side: Side) => name + (side === "L" ? " · Left" : " · Right");
export const cruciateParts: readonly AtlasPart[] = data.parts.flatMap(({ name }) =>
  (["L", "R"] as const).map((side) => ({ name: label(name, side), kind: "bones" as const }))
);
export function isCruciate(name: string) {
  return cruciateParts.some((part) => part.name === name);
}

function unpack(encoded: string) {
  const text = atob(encoded);
  const values = new Uint16Array(text.length / 2);
  for (let i = 0; i < values.length; i++)
    values[i] = text.charCodeAt(2 * i) | (text.charCodeAt(2 * i + 1) << 8);
  return values;
}

// The two sides are exact reflections in Z-Anatomy. The first and last
// surface rings are the tibial and femoral attachment footprints. Their
// order follows the mesh topology, even where the centreline doubles back.
function ligament(part: (typeof data.parts)[number], side: Side, anterior: boolean) {
  const source = new Int16Array(unpack(part.positions).buffer);
  const triangles = unpack(part.triangles);
  const vertices = Array.from({ length: source.length / 3 }, (_, i) =>
    new T.Vector3().fromArray(source, 3 * i).multiplyScalar(1 / scale)
  );
  if (side === "R") {
    for (const v of vertices) v.x *= -1;
    for (let i = 0; i < triangles.length; i += 3) {
      const t = triangles[i + 1];
      triangles[i + 1] = triangles[i + 2];
      triangles[i + 2] = t;
    }
  }
  const centres = Array.from({ length: vertices.length / width }, (_, ring) => {
    const center = new T.Vector3();
    for (let i = ring * width; i < (ring + 1) * width; i++) center.add(vertices[i]);
    return center.multiplyScalar(1 / width);
  });
  let total = 0;
  const arc = centres.map((c, i) => (total += i ? c.distanceTo(centres[i - 1]) : 0));
  const geometry = new T.BufferGeometry();
  geometry.setIndex(new T.BufferAttribute(triangles, 1));
  const position = new T.BufferAttribute(new Float32Array(source.length), 3).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute("position", position);
  const material = new T.MeshStandardMaterial({
    color: anterior ? 0xc1fa55 : 0x63b7ff,
    side: T.DoubleSide,
    roughness: 0.49
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = label(part.name, side);
  mesh.castShadow = mesh.receiveShadow = true;
  const q = new T.Quaternion(),
    offset = new T.Vector3();
  const clearance = new T.Vector3();
  const ramp = T.MathUtils.smoothstep;
  const v = new T.Vector3(),
    a = new T.Vector3(),
    b = new T.Vector3();
  const anchor = new T.Vector3();
  function pose(tibia: T.Object3D, femur: T.Object3D, pivot: T.Vector3) {
    a.copy(centres[0]).applyQuaternion(tibia.quaternion).add(tibia.position);
    b.copy(centres.at(-1)!).applyQuaternion(femur.quaternion).add(pivot);
    const bend = tibia.quaternion.angleTo(femur.quaternion);
    // At extension the source meshes intersect at the crossing. Offset
    // the two paths in opposite directions, fading in flexion as the
    // changing attachment geometry naturally separates them.
    const gap = (anterior ? 0.0045 : -0.0045) * (1 - ramp(bend, 0.27, 1.65));
    for (let r = 0; r < arc.length; r++) {
      const fraction = arc[r] / total;
      // Follow the femur more closely near the PCL's broad upper attachment.
      const t = anterior ? fraction : fraction + 0.45 * (1 - fraction) * ramp(r, 25, 32);
      q.slerpQuaternions(tibia.quaternion, femur.quaternion, t);
      // Rotate each cross-section intact. The ACL follows an arc about
      // the knee, while the PCL's centreline follows its changing chord.
      if (anterior) {
        offset.lerpVectors(tibia.position, pivot, t);
      } else {
        v.lerpVectors(centres[0], centres.at(-1)!, t).applyQuaternion(q);
        offset.lerpVectors(a, b, t).sub(v);
      }
      // The ACL's first few rings turn back through the tibial cap in
      // the rest mesh. Lift them locally, preserving both end caps.
      const lift = anterior && r > 0 ? 0.0018 * (1 - ramp(r, 1, 8)) : 0;
      clearance.set(0, lift, gap * ramp(r, 3, 17) * (1 - ramp(r, 19, 30)));
      offset.add(clearance.applyQuaternion(q));
      for (let i = r * width; i < (r + 1) * width; i++) {
        v.copy(vertices[i]).applyQuaternion(q).add(offset);
        position.setXYZ(i, v.x, v.y, v.z);
      }
      if (r === Math.floor(arc.length / 2)) anchor.copy(centres[r]).applyQuaternion(q).add(offset);
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  }
  return { mesh, pose, anchor };
}

export function attachKneeLigaments(atlas: Atlas, group: T.Group) {
  const sets = new Map<Side, ReturnType<typeof ligament>[]>();
  const pivot = new T.Vector3();
  let active: ReturnType<typeof ligament>[] | undefined;
  function update(side: Side | undefined, plane?: T.Plane | null, selected?: string) {
    if (active) for (const { mesh } of active) mesh.visible = false;
    active = undefined;
    if (!side) return;
    let parts = sets.get(side);
    if (!parts) {
      parts = data.parts.map((part, i) => ligament(part, side, i === 0));
      sets.set(side, parts);
      for (const { mesh } of parts) group.add(mesh);
    }
    active = parts;
    const hip = `hip${side}` as const,
      knee = `knee${side}` as const;
    const femur = group.children[atlas.joints.indexOf(hip)];
    const tibia = group.children[atlas.joints.indexOf(knee)];
    pivot.subVectors(atlas.bind[knee], atlas.bind[hip]).applyQuaternion(femur.quaternion).add(femur.position);
    for (const { mesh, pose } of active) {
      mesh.visible = !selected || mesh.name === selected;
      if (!mesh.visible) continue;
      pose(tibia, femur, pivot);
      const m = mesh.material;
      if (m.clippingPlanes?.[0] !== (plane ?? undefined)) {
        m.clippingPlanes = plane ? [plane] : null;
        m.clipShadows = !!plane;
        m.needsUpdate = true;
      }
    }
  }
  function landmark(name: string) {
    return active?.find(({ mesh }) => mesh.visible && mesh.name === name)?.anchor.clone();
  }
  function identify(ray: T.Raycaster, maxDistance = Infinity) {
    let distance = maxDistance,
      name = "";
    for (const { mesh } of active ?? []) {
      if (!mesh.visible) continue;
      mesh.updateWorldMatrix(true, false);
      const plane = mesh.material.clippingPlanes?.[0];
      for (const hit of ray.intersectObject(mesh, false)) {
        if (hit.distance >= distance || (plane && plane.distanceToPoint(hit.point) < 0)) continue;
        distance = hit.distance;
        name = mesh.name;
      }
    }
    return name;
  }
  function dispose() {
    for (const parts of sets.values())
      for (const { mesh } of parts) {
        mesh.removeFromParent();
        mesh.material.dispose();
        mesh.geometry.dispose();
      }
    active = undefined;
    sets.clear();
  }
  return { update, landmark, identify, dispose };
}
