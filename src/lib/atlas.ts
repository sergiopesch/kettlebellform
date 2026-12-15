import { decodeFields, poseCorrectives, type PoseField } from "./poseCorrectives";
import * as T from "three";
import { MuscleMesh, type ExplodeRegion } from "./explode";
import { specimenZoom, tissueWindow } from "./dissection";
import { cruciateWindows, type Dissection } from "./studyFocus";
import { attachKneeLigaments, isCruciate, cruciateParts } from "./kneeLigaments";
import { atlasJoints } from "./atlasJoints";
import { tissueMaterial } from "./atlasMaterial";
import atlasUrl from "../assets/atlas.bin?url";
import type { BindPose, Rig } from "./athleteRig";

// The Blender pipeline emits a local gzip stream with a length-prefixed
// manifest. The source and exact layout are in scripts/build-atlas.py.
export type AtlasPart = { name: string; kind: "bones" | "muscles" };
export type AtlasSelection = AtlasPart & { isolated: boolean; fromSearch?: boolean; hideBones?: boolean };

type Surface = {
  kind: "bones" | "muscles";
  parts: [name: string, vertices: number, triangles: number][];
  vertices: number;
  triangles: number;
};
type Header = {
  bind: Record<keyof BindPose, [number, number, number]>;
  surfaces: Surface[];
  wordLayout?: "split";
  correctives?: { offset: number; groups: PoseField[] };
};

function displayName(name: string) {
  const side = name.endsWith(".l") ? "Left" : name.endsWith(".r") ? "Right" : "";
  const structure = name.replace(/\.[lr]$/, "").replace(/[()]/g, "");
  return side ? structure + " · " + side : structure;
}

// Area-weighted normals for the indexed atlas. Accumulate straight into
// the packed Float32 buffer to avoid millions of generic attribute calls
// while the viewer is waiting for the first frame.
function vertexNormals(
  position: Float32Array,
  index: Uint32Array,
  normal: Float32Array,
  part?: { start: number; count: number; firstVertex: number; vertices: number }
) {
  const start = part?.start ?? 0,
    end = start + (part?.count ?? index.length);
  const first = part ? 3 * part.firstVertex : 0,
    last = part ? first + 3 * part.vertices : normal.length;
  if (part) normal.fill(0, first, last);
  for (let i = start; i < end; i += 3) {
    const a = 3 * index[i],
      b = 3 * index[i + 1],
      c = 3 * index[i + 2];
    const x = position[c] - position[b],
      y = position[c + 1] - position[b + 1],
      z = position[c + 2] - position[b + 2];
    const u = position[a] - position[b],
      v = position[a + 1] - position[b + 1],
      w = position[a + 2] - position[b + 2];
    const nx = y * w - z * v,
      ny = z * u - x * w,
      nz = x * v - y * u;
    for (let j = i; j < i + 3; j++) {
      const k = 3 * index[j];
      normal[k] += nx;
      normal[k + 1] += ny;
      normal[k + 2] += nz;
    }
  }
  for (let i = first; i < last; i += 3) {
    const x = normal[i],
      y = normal[i + 1],
      z = normal[i + 2];
    const scale = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    normal[i] = x * scale;
    normal[i + 1] = y * scale;
    normal[i + 2] = z * scale;
  }
}

export function decodeAtlas(buffer: ArrayBuffer) {
  const size = new DataView(buffer).getUint32(0, true);
  const header: Header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size)));
  let offset = 4 + size;
  function bytes(length: number) {
    const stream = new Uint8Array(buffer, offset, length);
    offset += length;
    return stream;
  }
  // pack-atlas.py puts the low bytes first, then the high bytes. The
  // original atlas interleaves them. Read both in place, even if unaligned.
  if (header.wordLayout !== undefined && header.wordLayout !== "split")
    throw new Error("Unsupported atlas word layout");
  const stride = header.wordLayout === "split" ? 1 : 2;
  function words(count: number, signed = false) {
    const low = bytes(count * 2);
    const high = signed ? new Int8Array(buffer, low.byteOffset, low.length) : low;
    const gap = stride === 1 ? count : 1;
    return (i: number) => low[i * stride] | (high[i * stride + gap] << 8);
  }
  function shorts(count: number, scale: number) {
    const read = words(count, true);
    const values = new Float32Array(count);
    for (let i = 0; i < count; i++) values[i] = read(i) / scale;
    return values;
  }
  const joints = Object.keys(header.bind) as (keyof BindPose)[];
  const bind = Object.fromEntries(
    joints.map((name) => [name, new T.Vector3(...header.bind[name])])
  ) as BindPose;
  const skinning = atlasJoints(bind, joints);
  const names = [""];
  const catalog: AtlasPart[] = [];
  const surfaces = header.surfaces.map(({ kind, parts, vertices: n, triangles }) => {
    const geometry = new T.BufferGeometry();
    const position = shorts(n * 3, 16000);
    geometry.setAttribute("position", new T.BufferAttribute(position, 3));
    const uv = shorts(n * 2, 60000);
    geometry.setAttribute("uv", new T.BufferAttribute(uv, 2));
    const skin = bytes(n * 3),
      tissue = bytes(n * 2),
      ao = bytes(n);
    const ids = new Uint8Array(n * 4),
      weights = new Uint8Array(n * 4);
    const samples = new Uint8Array(n * 3);
    for (let i = 0; i < n; i++) {
      ids[4 * i] = skin[3 * i];
      ids[4 * i + 1] = skin[3 * i + 1];
      weights[4 * i] = 255 - skin[3 * i + 2];
      weights[4 * i + 1] = skin[3 * i + 2];
      samples[3 * i] = tissue[2 * i];
      samples[3 * i + 1] = tissue[2 * i + 1];
      samples[3 * i + 2] = ao[i];
    }
    const local = words(triangles * 3);
    const indices = new Uint32Array(triangles * 3);
    const structures = new Uint16Array(n);
    let start = 0,
      index = 0;
    const bounds: {
      id: number;
      box: T.Box3;
      joints: number[];
      start: number;
      count: number;
      firstVertex: number;
      vertices: number;
    }[] = [];
    const point = new T.Vector3();
    for (const [name, count, faces] of parts) {
      skinning.attach(name, start, start + count, position, ids, weights);
      // A vertex blended between bones stays inside the union of their
      // transformed bounds. Keep the ranges so a tap tests only nearby parts.
      const box = new T.Box3(),
        influences = new Set<number>();
      for (let i = start; i < start + count; i++) {
        box.expandByPoint(point.fromArray(position, 3 * i));
        influences.add(ids[4 * i]);
        if (weights[4 * i + 1]) influences.add(ids[4 * i + 1]);
      }
      bounds.push({
        id: names.length,
        box,
        joints: [...influences],
        start: index,
        count: faces * 3,
        firstVertex: start,
        vertices: count
      });
      // The major axis of a broad abdominal sheet is almost vertical.
      // Give the two illustrated oblique layers opposing diagonal grain
      // around the trunk. These are illustrative directions, like the
      // principal-axis texture of the other muscles, not measurements.
      if (/^(External|Internal) abdominal oblique muscle/.test(name)) {
        const direction = name.startsWith("External") ? 1 : -1;
        for (let i = start; i < start + count; i++) {
          const x = Math.abs(position[3 * i]);
          const y = position[3 * i + 1] - 1;
          const z = position[3 * i + 2];
          // U is depth and V is width across fibres. Turn the plane
          // halfway around the flank so V works on the front and side.
          uv[2 * i] = (x + z) * Math.SQRT1_2;
          uv[2 * i + 1] = (x - z) * Math.SQRT1_2 - direction * y * 0.75;
        }
      }
      const label = displayName(name);
      catalog.push({ name: label, kind });
      structures.fill(names.length, start, start + count);
      names.push(label);
      const end = index + 3 * faces;
      for (; index < end; index++) indices[index] = local(index) + start;
      start += count;
    }
    if (start !== n || index !== indices.length) throw new Error("Incomplete anatomy data");
    geometry.setIndex(new T.BufferAttribute(indices, 1));
    geometry.setAttribute("skinIndex", new T.BufferAttribute(ids, 4));
    geometry.setAttribute("skinWeight", new T.BufferAttribute(weights, 4, true));
    geometry.setAttribute("tissue", new T.BufferAttribute(samples, 3));
    geometry.setAttribute("structure", new T.BufferAttribute(structures, 1));
    const normals = new Float32Array(position.length);
    vertexNormals(position, indices, normals);
    geometry.setAttribute("normal", new T.BufferAttribute(normals, 3));
    return { kind, geometry, bounds };
  });
  const muscle = surfaces.find((s) => s.kind === "muscles")!;
  if (header.correctives && header.correctives.offset !== offset - 4 - size)
    throw new Error("Invalid pose field offset");
  const fields = decodeFields(header.correctives?.groups ?? [], bytes, bind, muscle.geometry, muscle.bounds);
  const affected = new Set(fields.flatMap((field) => field.parts.map((p) => p.id)));
  const rest = fields.length
    ? (muscle.geometry.getAttribute("position").array as Float32Array).slice()
    : undefined;
  if (offset !== buffer.byteLength) throw new Error("Unexpected atlas data");
  return {
    joints: skinning.joints,
    skinning,
    bind,
    surfaces,
    names,
    catalog,
    fields,
    affected,
    rest,
    supplemental: cruciateParts
  };
}

export async function loadAtlas() {
  const response = await fetch(atlasUrl);
  if (!response.ok || !response.body) throw new Error("Anatomy data unavailable");
  const decoded = response.body.pipeThrough(new DecompressionStream("gzip"));
  return decodeAtlas(await new Response(decoded).arrayBuffer());
}

type Atlas = ReturnType<typeof decodeAtlas>;

export function createAtlas(atlas: Atlas, ghost: boolean) {
  const group = new T.Group();
  const bones = atlas.skinning.pivots.map((pivot) => {
    const bone = new T.Bone();
    bone.position.copy(pivot);
    return bone;
  });
  group.add(...bones);
  const ligaments = ghost ? undefined : attachKneeLigaments(atlas, group);
  group.updateMatrixWorld();
  const skeleton = new T.Skeleton(bones);
  const selected = { value: 0 };
  const secondary = { value: 0 };
  const region = { value: 0 };
  // The source muscle and bone collections omit the globe. Small, schematic
  // eyes give the orbital muscles a neutral point of reference.
  const eyes = new T.Group();
  if (!ghost) {
    for (const sign of [-1, 1]) {
      const globe = new T.Mesh(
        new T.SphereGeometry(0.0124, 36, 24),
        new T.MeshStandardMaterial({
          color: 0xdad3bf,
          roughness: 0.29
        })
      );
      const iris = new T.Mesh(
        new T.SphereGeometry(0.0061, 24, 18),
        new T.MeshStandardMaterial({
          color: 0x456568,
          roughness: 0.25
        })
      );
      iris.scale.z = 0.36;
      iris.position.z = 0.0107;
      const pupil = new T.Mesh(
        new T.SphereGeometry(0.0028, 20, 12),
        new T.MeshStandardMaterial({
          color: 0x182126,
          roughness: 0.15
        })
      );
      pupil.position.z = 0.0106;
      globe.add(iris, pupil);
      globe.position.set(0.031 * sign, atlas.bind.head.y + 0.089, 0.064).sub(atlas.bind.head);
      eyes.add(globe);
    }
    bones[atlas.joints.indexOf("head")].add(eyes);
  }
  const surfaces = atlas.surfaces.map(({ geometry, kind, bounds }) => {
    const material = ghost
      ? new T.MeshBasicMaterial({
          color: 0x8ac7ff,
          transparent: true,
          opacity: 0.24,
          depthWrite: false,
          side: T.BackSide
        })
      : tissueMaterial(kind === "bones", region, selected, secondary);
    // Comparison has its own pose. Only its mutable muscle positions
    // need a private buffer (the ghost is unlit).
    let view = geometry;
    if (ghost) {
      view = new T.BufferGeometry();
      view.setIndex(geometry.index);
      for (const [name, attr] of Object.entries(geometry.attributes)) view.setAttribute(name, attr);
    }
    if (ghost && kind === "muscles" && atlas.rest)
      view.setAttribute("position", new T.BufferAttribute(atlas.rest.slice(), 3));
    const mesh =
      kind === "muscles"
        ? new MuscleMesh(view, material, atlas.names, bounds, atlas.joints, bones)
        : new T.SkinnedMesh(view, material);
    mesh.bind(skeleton);
    mesh.castShadow = mesh.receiveShadow = !ghost;
    mesh.frustumCulled = false;
    group.add(mesh);
    // Poses are constrained by the rig. Use a conservative fixed sphere
    // to avoid skinning the entire atlas for every selection.
    mesh.boundingSphere = new T.Sphere(new T.Vector3(0, 1, 0), 3);
    return { mesh, kind, bounds, source: view, all: bounds };
  });
  type Part = (typeof surfaces)[number]["bounds"][number];
  const muscles = surfaces.find((s) => s.kind === "muscles")!;
  const tissue = muscles.source;
  const muscleMesh = muscles.mesh as MuscleMesh;
  const correctives = atlas.rest
    ? poseCorrectives(
        tissue,
        atlas.fields,
        atlas.rest,
        ghost
          ? undefined
          : (part) =>
              vertexNormals(
                tissue.getAttribute("position").array as Float32Array,
                tissue.index!.array as Uint32Array,
                tissue.getAttribute("normal").array as Float32Array,
                part
              )
      )
    : undefined;
  const windows = new Map<typeof muscles, ReturnType<typeof tissueWindow<Part>>>();
  let study: Dissection | undefined;
  function expose(next?: Dissection) {
    if (study === next) return;
    study = next;
    const names = next?.pairOnly ? next.structures.map((s) => s.name) : next?.visible;
    const ids = new Set(names?.map((name) => atlas.names.indexOf(name)));
    for (const surface of surfaces) {
      if (next && (surface.kind === "muscles" || next.pairOnly || next.local)) {
        let window = windows.get(surface);
        if (!window) {
          window = tissueWindow(surface.source, surface.all, atlas.names);
          windows.set(surface, window);
        }
        surface.bounds = window.show(ids);
        surface.mesh.geometry = window.view;
      } else {
        surface.mesh.geometry = surface.source;
        surface.bounds = surface.all;
      }
    }
  }
  function zoomFor(name: string) {
    if (isCruciate(name)) return 18;
    const id = atlas.names.indexOf(name);
    for (const surface of surfaces) {
      const part = surface.all.find((p) => p.id === id);
      if (part) return specimenZoom(part.box.getSize(new T.Vector3()).length());
    }
    return 1;
  }
  const centres = new Map<number, number>();
  function centreVertex(mesh: T.SkinnedMesh, part: Part) {
    const cached = centres.get(part.id);
    if (cached !== undefined) return cached;
    const center = part.box.getCenter(new T.Vector3()),
      point = new T.Vector3();
    let min = Infinity,
      vertex = part.firstVertex;
    // Pick the same material point no matter which phase is viewed first.
    const vertices = mesh.geometry.getAttribute("position");
    const rest = mesh === muscleMesh ? atlas.rest : undefined;
    for (let i = vertex; i < part.firstVertex + part.vertices; i++) {
      if (rest) point.fromArray(rest, 3 * i);
      else point.fromBufferAttribute(vertices, i);
      const distance = point.distanceToSquared(center);
      if (distance < min) {
        min = distance;
        vertex = i;
      }
    }
    centres.set(part.id, vertex);
    return vertex;
  }
  function landmark(name: string) {
    if (isCruciate(name)) return ligaments?.landmark(name);
    const id = atlas.names.indexOf(name);
    for (const { mesh, bounds } of surfaces) {
      const part = bounds.find((p) => p.id === id);
      if (part && mesh.visible) return mesh.getVertexPosition(centreVertex(mesh, part), new T.Vector3());
    }
  }

  // Layer changes may hide the structure. Keep following the same posed
  // material point, independent of selection, visibility and separation.
  function cameraLandmark(name: string) {
    if (isCruciate(name)) {
      const joint = name.endsWith(" · Left") ? "kneeL" : "kneeR";
      return bones[atlas.joints.indexOf(joint)].position.clone();
    }
    const id = atlas.names.indexOf(name);
    for (const { mesh, all } of surfaces) {
      const part = all.find((p) => p.id === id);
      if (!part) continue;
      const vertex = centreVertex(mesh, part);
      return mesh === muscleMesh
        ? muscleMesh.nativePosition(vertex, new T.Vector3())
        : mesh.getVertexPosition(vertex, new T.Vector3());
    }
  }
  function separate(amount: number, area?: ExplodeRegion) {
    muscleMesh.separate(amount, area);
  }

  function update(rig: Rig, muscles: boolean, focus: number, trackMuscle = false) {
    region.value = focus;
    eyes.visible = muscles;
    atlas.skinning.update(rig, bones);
    muscleMesh.poseOffsets();
    if (muscles || trackMuscle) correctives?.update(rig);
    for (const { mesh, kind } of surfaces)
      mesh.visible = muscles ? !ghost || kind === "muscles" : kind === "bones";
  }
  let picked: { mesh: T.SkinnedMesh; vertex: number } | null = null;
  let currentId = 0;

  // A muscle can be exposed over its bony landmarks by drawing just its
  // index range. No geometry is cut or displaced. Bone isolation removes
  // the remainder of the skeleton. Keep all transforms for phase playback.
  function select(selection?: AtlasSelection | null, focus?: Dissection, sliceSide?: "L" | "R") {
    const solo = selection && isCruciate(selection.name) ? selection : undefined;
    const cruciate = solo?.name ?? (!selection && focus ? focus.structures[0].name : undefined);
    const ligamentSide =
      cruciate && isCruciate(cruciate) ? (cruciate.endsWith(" · Left") ? "L" : "R") : undefined;
    ligaments?.update(ligamentSide ?? sliceSide, section, solo?.isolated ? solo.name : undefined);
    expose(solo && ligamentSide ? cruciateWindows[ligamentSide] : selection ? undefined : focus);
    secondary.value = 0;
    if (study) {
      currentId = 0;
      picked = null;
      eyes.visible = false;
      selected.value = Math.max(0, atlas.names.indexOf(study.structures[0].name));
      secondary.value = Math.max(0, atlas.names.indexOf(study.structures[1].name));
      for (const surface of surfaces) {
        surface.mesh.visible = !solo?.isolated && surface.bounds.length > 0;
        surface.source.setDrawRange(0, Infinity);
      }
      return;
    }
    const id = selection ? atlas.names.indexOf(selection.name) : 0;
    if (id <= 0) {
      if (currentId) resetSelection();
      selected.value = 0;
      return;
    }
    currentId = id;
    const isolated = !!selection?.isolated;
    selected.value = isolated ? 0 : id;
    if (isolated) eyes.visible = false;
    for (const { mesh, kind, bounds } of surfaces) {
      const range = bounds.find((part) => part.id === id);
      if (range) {
        if (
          isolated ||
          !picked ||
          picked.mesh !== mesh ||
          mesh.geometry.getAttribute("structure").getX(picked.vertex) !== id
        ) {
          picked = { mesh, vertex: centreVertex(mesh, range) };
        }
        mesh.visible = true;
        mesh.geometry.setDrawRange(isolated ? range.start : 0, isolated ? range.count : Infinity);
      } else {
        mesh.geometry.setDrawRange(0, Infinity);
        if (isolated)
          mesh.visible = !ghost && kind === "bones" && selection?.kind === "muscles" && !selection.hideBones;
      }
    }
  }
  function clear() {
    ligaments?.update(undefined);
    resetSelection();
  }
  function resetSelection() {
    expose();
    secondary.value = 0;
    currentId = 0;
    selected.value = 0;
    picked = null;

    for (const { mesh } of surfaces) mesh.geometry.setDrawRange(0, Infinity);
  }
  function highlight(name?: string) {
    selected.value = name ? Math.max(0, atlas.names.indexOf(name)) : 0;
  }
  // Peel cuts soft tissue, anatomical sections cut all tissues. Share the plane with picking
  // and tiled exports, so a visible bone remains selectable after orbiting.
  let section: T.Plane | null = null;
  let allLayers = false;
  function reveal(plane: T.Plane | null, includeBones = false) {
    if (section === plane && allLayers === includeBones) return;
    section = plane;
    allLayers = includeBones;
    const setPlane = (material: T.Material, enabled = true) => {
      material.clippingPlanes = plane && enabled ? [plane] : null;
      material.clipShadows = true;
      material.needsUpdate = true;
    };
    for (const { kind, mesh } of surfaces) {
      setPlane(mesh.material, kind === "muscles" || includeBones);
      if (mesh.customDepthMaterial) setPlane(mesh.customDepthMaterial, kind === "muscles" || includeBones);
    }
    for (const mesh of group.children) {
      if (mesh instanceof T.Mesh && isCruciate(mesh.name)) setPlane(mesh.material);
    }
    eyes.traverse((obj) => {
      if (obj instanceof T.Mesh) setPlane(obj.material);
    });
  }
  // The atlas shares indexed vertices. Skin only the candidate structures
  // and only once per vertex, reusing one small scratch array across taps.
  // Atlas meshes bind at identity, so boneWorld * inverseBind yields a
  // world-space point directly, including transforms of the parent group.
  const posed: T.Vector3[] = [];
  function identify(raycaster: T.Raycaster, obstruction?: T.Object3D | null) {
    group.updateMatrixWorld();
    const transforms = bones.map((bone, i) =>
      new T.Matrix4().multiplyMatrices(bone.matrixWorld, skeleton.boneInverses[i])
    );
    const { ray, near, far } = raycaster;
    const shift = new T.Vector3();
    const linear = new T.Matrix3().setFromMatrix4(muscleMesh.matrixWorld);
    const worldShift = (id: number) => muscleMesh.offset(id, shift).applyMatrix3(linear);
    const box = new T.Box3(),
      working = new T.Box3();
    const point = new T.Vector3(),
      blended = new T.Vector3();
    const hits: T.Intersection[] = [];
    if (obstruction?.visible) raycaster.intersectObject(obstruction, true, hits);
    if (eyes.visible) raycaster.intersectObject(eyes, true, hits);
    const clipped = (mesh: T.Mesh, p: T.Vector3) =>
      section &&
      !Array.isArray(mesh.material) &&
      mesh.material.clippingPlanes &&
      section.distanceToPoint(p) < 0;
    let nearest = far;
    for (const hit of hits) {
      if (hit.object instanceof T.Mesh && !clipped(hit.object, hit.point))
        nearest = Math.min(nearest, hit.distance);
    }

    // Test from front to back. Once we hit the surface, structures with
    // their closest possible vertex behind that hit cannot affect picking.
    const candidates: { mesh: T.SkinnedMesh; part: Part; distance: number }[] = [];
    for (const { mesh, bounds } of surfaces) {
      if (!mesh.visible) continue;
      const { start, count } = mesh.geometry.drawRange;
      for (const part of bounds) {
        if (part.start < start || part.start >= start + count) continue;
        box.makeEmpty();
        for (const id of part.joints) box.union(working.copy(part.box).applyMatrix4(transforms[id]));
        // Each rigid transform preserves the 50 mm pose offset bound.
        if (atlas.affected.has(part.id)) box.expandByScalar(0.05);
        if (mesh === muscleMesh) box.translate(worldShift(part.id));
        if (!ray.intersectBox(box, point)) continue;
        const distance = box.containsPoint(ray.origin) ? 0 : ray.origin.distanceTo(point);
        if (distance <= nearest) candidates.push({ mesh, part, distance });
      }
    }
    candidates.sort((a, b) => a.distance - b.distance);
    // A miss must leave a current dissection intact. The caller updates
    // the view on a hit; just remember its anchor here.
    let hitId = 0;
    for (const { mesh, part, distance } of candidates) {
      if (distance > nearest) break;
      const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
      const { firstVertex, vertices, start, count, id } = part;
      if (mesh === muscleMesh) worldShift(id);
      // Only the first two skin weights are populated by the atlas builder.
      for (let i = 0; i < vertices; i++) {
        const v = firstVertex + i;
        const target = (posed[i] ??= new T.Vector3());
        target.fromBufferAttribute(position, v);
        const t = skinWeight.getY(v);
        if (t) blended.copy(target).applyMatrix4(transforms[skinIndex.getY(v)]);
        target.applyMatrix4(transforms[skinIndex.getX(v)]);
        if (t) target.lerp(blended, t);
        if (mesh === muscleMesh) target.add(shift);
      }
      const indices = mesh.geometry.index!.array;
      for (let i = start; i < start + count; i += 3) {
        if (
          !ray.intersectTriangle(
            posed[indices[i] - firstVertex],
            posed[indices[i + 1] - firstVertex],
            posed[indices[i + 2] - firstVertex],
            false,
            point
          )
        )
          continue;
        const d = ray.origin.distanceTo(point);
        if (d < near || d > nearest || clipped(mesh, point)) continue;
        nearest = d;
        picked = { mesh, vertex: indices[i] };
        hitId = id;
      }
    }
    return ligaments?.identify(raycaster, nearest) || atlas.names[hitId];
  }
  function anchor() {
    if (study) {
      if (study.joint) {
        const side = study.joint.side;
        const index = atlas.joints.indexOf(`${study.joint.region}${side}` as const);
        const center = bones[index].position.clone();
        // Keep long structures in view, even when the hip is above both
        // muscle origins. Follow the proximal segment in every pose.
        if (study.joint.region === "hip") {
          const knee = bones[atlas.joints.indexOf(`knee${side}` as const)];
          center.lerp(knee.position, study.pairOnly ? 0.4 : 0.25);
        } else if (study.joint.region === "shoulder") {
          const elbow = bones[atlas.joints.indexOf(`elbow${side}` as const)];
          center.lerp(elbow.position, 0.17);
        }
        return center;
      }
      group.updateMatrixWorld();
      const [a, b] = study.structures.map((part) => landmark(part.name));
      return a && b ? a.lerp(b, 0.5) : (a ?? b);
    }
    if (!picked) return;
    group.updateMatrixWorld();
    return picked.mesh.getVertexPosition(picked.vertex, new T.Vector3());
  }
  return {
    group,
    update,
    identify,
    clear,
    anchor,
    select,
    highlight,
    landmark,
    cameraLandmark,
    separate,
    reveal,
    zoomFor,
    dispose: () => ligaments?.dispose()
  };
}
