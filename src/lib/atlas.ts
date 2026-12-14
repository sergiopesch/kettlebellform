import * as T from "three";
import atlasUrl from "../assets/atlas.bin?url";
import type { BindPose, Rig } from "./athleteRig";

// The Blender pipeline emits a local gzip stream with a length-prefixed
// manifest. The source and exact layout are in scripts/build-atlas.py.
export type AtlasPart = { name: string; kind: "bones" | "muscles" };
export type AtlasSelection = AtlasPart & { isolated: boolean; fromSearch?: boolean };

type Surface = {
  kind: "bones" | "muscles";
  parts: [name: string, vertices: number, triangles: number][];
  vertices: number;
  triangles: number;
};
type Header = { bind: Record<keyof BindPose, [number, number, number]>; surfaces: Surface[] };

function displayName(name: string) {
  const side = name.endsWith(".l") ? "Left" : name.endsWith(".r") ? "Right" : "";
  const structure = name.replace(/\.[lr]$/, "").replace(/[()]/g, "");
  return side ? structure + " · " + side : structure;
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
  // Copy unaligned two-byte streams into aligned typed arrays.
  function shorts(count: number, scale: number) {
    const stream = new Int16Array(bytes(count * 2).slice().buffer);
    return Float32Array.from(stream, (x) => x / scale);
  }
  const joints = Object.keys(header.bind) as (keyof BindPose)[];
  const bind = Object.fromEntries(
    joints.map((name) => [name, new T.Vector3(...header.bind[name])])
  ) as BindPose;
  const names = [""];
  const catalog: AtlasPart[] = [];
  const surfaces = header.surfaces.map(({ kind, parts, vertices: n, triangles }) => {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.BufferAttribute(shorts(n * 3, 16000), 3));
    geometry.setAttribute("uv", new T.BufferAttribute(shorts(n * 2, 60000), 2));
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
    const local = new Uint16Array(bytes(triangles * 6).slice().buffer);
    const indices = new Uint32Array(local.length);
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
      // A vertex blended between bones stays inside the union of their
      // transformed bounds. Keep the ranges so a tap tests only nearby parts.
      const box = new T.Box3(),
        influences = new Set<number>();
      for (let i = start; i < start + count; i++) {
        box.expandByPoint(point.fromBufferAttribute(geometry.getAttribute("position"), i));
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
      catalog.push({ name: displayName(name), kind });
      structures.fill(names.length, start, start + count);
      names.push(displayName(name));
      const end = index + 3 * faces;
      for (; index < end; index++) indices[index] = local[index] + start;
      start += count;
    }
    if (start !== n || index !== indices.length) throw new Error("Incomplete anatomy data");
    geometry.setIndex(new T.BufferAttribute(indices, 1));
    geometry.setAttribute("skinIndex", new T.BufferAttribute(ids, 4));
    geometry.setAttribute("skinWeight", new T.BufferAttribute(weights, 4, true));
    geometry.setAttribute("tissue", new T.BufferAttribute(samples, 3));
    geometry.setAttribute("structure", new T.BufferAttribute(structures, 1));
    geometry.computeVertexNormals();
    return { kind, geometry, bounds };
  });
  if (offset !== buffer.byteLength) throw new Error("Unexpected atlas data");
  return { joints, bind, surfaces, names, catalog };
}

export async function loadAtlas() {
  const response = await fetch(atlasUrl);
  if (!response.ok || !response.body) throw new Error("Anatomy data unavailable");
  const decoded = response.body.pipeThrough(new DecompressionStream("gzip"));
  return decodeAtlas(await new Response(decoded).arrayBuffer());
}

type Atlas = ReturnType<typeof decodeAtlas>;

function tissueMaterial(bone: boolean, region: T.IUniform<number>, selected: T.IUniform<number>) {
  const material = new T.MeshStandardMaterial({
    roughness: bone ? 0.5 : 0.455,
    side: T.DoubleSide
  });
  material.customProgramCacheKey = () => (bone ? "osseous" : "muscle");
  material.onBeforeCompile = (shader) => {
    shader.uniforms.region = region;
    shader.uniforms.selected = selected;
    const varyings = "varying vec4 surface; varying vec2 transverse;\n";
    shader.vertexShader =
      varyings +
      "attribute vec3 tissue; attribute float structure;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        surface = vec4(tissue.x / 255.0, tissue.y, tissue.z / 255.0, structure);
        transverse = uv;`
      );
    shader.fragmentShader =
      varyings +
      `uniform float region; uniform float selected;
       // Compact value noise in the transverse plane. Unlike screen-space
       // noise the texture remains fixed to each muscle as the rig moves.
       float fleck(vec2 p) {
         vec3 q = fract(p.xyx * vec3(.1031,.1030,.0973));
         q += dot(q,q.yzx + 33.33);
         return fract((q.x + q.y)*q.z);
       }
       float fibres(vec2 p){
         vec2 cell = floor(p);
         vec2 f = fract(p);
         vec2 fade = f*f*(3.0 - 2.0*f);
         float a = mix(fleck(cell),fleck(cell+vec2(1.,0.)),fade.x);
         float b = mix(fleck(cell+vec2(0.,1.)),fleck(cell+vec2(1.)),fade.x);
         return mix(a,b,fade.y)-.5;
       }
      ` +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
        vec2 st = transverse * 1000.0;
        float mottling = fibres(st*.16 + surface.w);
        float connective = smoothstep(0.06,0.94,surface.x + mottling*.13);
        ${
          bone
            ? `
          vec3 tint = mix(vec3(.78,.64,.46), vec3(.57,.71,.76), connective) * (1.+mottling*.105);
          float relief = .08*mottling;
        `
            : `
          // Millimetre-scale strands follow the local long axis in bind space.
          // Suppress frequencies approaching a pixel to avoid shimmering on playback.
          vec2 cords = st + vec2(.8,-.45)*mottling;
          float frequency = max(length(dFdx(st)),length(dFdy(st)));
          float bundles = fibres(cords*.52 + surface.w) * (1.0-smoothstep(.9,3.7,frequency));
          float strands = fibres(cords*1.68) * (1.0-smoothstep(.36,1.25,frequency));
          float relief = .48*bundles + .55*strands + .22*mottling;
          vec3 muscle = mix(vec3(.29,.021,.018),vec3(.57,.096,.062),
            .53 + .25*sin(surface.w*4.1) + mottling*.22);
          vec3 tint = mix(muscle,vec3(.78,.67,.53),connective) * (1.0+relief);
          if (region>0.0) {
            if (abs(surface.y-region)<.25) tint = vec3(.47,.93,.068) * (1.0+relief);
            else if (abs(surface.y-region-1.0)<.25) tint = vec3(.10,.43,.99) * (1.0+relief);
            else tint *= .52;
          }
        `
        }
        if (selected > 0.0 && abs(surface.w-selected) < .25) tint = vec3(.56,.98,.07);
        float occlusion = mix(.17,1.0,pow(surface.z, .82));
        diffuseColor.rgb = tint * occlusion;
      `
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
      roughnessFactor = clamp(roughnessFactor - .075*connective + relief*.13,.27,.65);
      `
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
        // Perturb the view-space normal with filtered submillimetre relief.
        // A determinant guard handles edge-on fragments and tiny triangles.
        vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
        vec3 r1 = cross(dy,normal), r2 = cross(normal,dx);
        float area = dot(dx,r1);
        vec3 detail = dFdx(relief)*r1 + dFdy(relief)*r2;
        normal = normalize(normal - sign(area)*.00034*detail/max(abs(area),1e-9));
      `
        );
  };
  return material;
}

export function createAtlas(atlas: Atlas, ghost: boolean) {
  const group = new T.Group();
  const bones = atlas.joints.map((key) => {
    const bone = new T.Bone();
    bone.position.copy(atlas.bind[key]);
    return bone;
  });
  group.add(...bones);
  group.updateMatrixWorld();
  const skeleton = new T.Skeleton(bones);
  const selected = { value: 0 };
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
      : tissueMaterial(kind === "bones", region, selected);
    // Keep comparison ranges separate from the primary model without
    // duplicating the underlying vertex or index buffers.
    let view = geometry;
    if (ghost) {
      view = new T.BufferGeometry();
      view.setIndex(geometry.index);
      for (const [name, attr] of Object.entries(geometry.attributes)) view.setAttribute(name, attr);
    }
    const mesh = new T.SkinnedMesh(view, material);
    mesh.bind(skeleton);
    mesh.castShadow = mesh.receiveShadow = !ghost;
    mesh.frustumCulled = false;
    group.add(mesh);
    // Poses are constrained by the rig. Use a conservative fixed sphere
    // to avoid skinning the entire atlas for every selection.
    mesh.boundingSphere = new T.Sphere(new T.Vector3(0, 1, 0), 3);
    return { mesh, kind, bounds };
  });
  type Part = (typeof surfaces)[number]["bounds"][number];
  const centres = new Map<number, number>();
  function centreVertex(mesh: T.SkinnedMesh, part: Part) {
    const cached = centres.get(part.id);
    if (cached !== undefined) return cached;
    const center = part.box.getCenter(new T.Vector3()),
      point = new T.Vector3();
    let min = Infinity,
      vertex = part.firstVertex;
    for (let i = vertex; i < part.firstVertex + part.vertices; i++) {
      const distance = point
        .fromBufferAttribute(mesh.geometry.getAttribute("position"), i)
        .distanceToSquared(center);
      if (distance < min) {
        min = distance;
        vertex = i;
      }
    }
    centres.set(part.id, vertex);
    return vertex;
  }
  function landmark(name: string) {
    const id = atlas.names.indexOf(name);
    for (const { mesh, bounds } of surfaces) {
      const part = bounds.find((p) => p.id === id);
      if (part && mesh.visible) return mesh.getVertexPosition(centreVertex(mesh, part), new T.Vector3());
    }
  }

  // Spread intact muscle meshes away from their nearest skeletal segment.
  // Work in bind space so skinning, ray picking and the 4K exporter agree.
  function prepareSpread() {
    const { mesh, bounds } = surfaces.find((s) => s.kind === "muscles")!;
    const pos = mesh.geometry.getAttribute("position") as T.BufferAttribute;
    const original = pos.array.slice();
    const b = atlas.bind;
    const axes = [new T.Line3(b.hips, b.head)];
    for (const side of ["L", "R"] as const) {
      axes.push(
        new T.Line3(b[`shoulder${side}`], b[`elbow${side}`]),
        new T.Line3(b[`elbow${side}`], b[`wrist${side}`]),
        new T.Line3(b[`hip${side}`], b[`knee${side}`]),
        new T.Line3(b[`knee${side}`], b[`ankle${side}`])
      );
    }
    const parts = bounds.map((part) => {
      const center = part.box.getCenter(new T.Vector3());
      const near = new T.Vector3(),
        axisPoint = new T.Vector3();
      let min = Infinity;
      for (const axis of axes) {
        axis.closestPointToPoint(center, true, near);
        if (near.distanceToSquared(center) < min) {
          min = near.distanceToSquared(center);
          axisPoint.copy(near);
        }
      }
      const dir = center.clone().sub(axisPoint).normalize();
      // Fan limbs outwards and keep the face, fingers and feet together.
      dir.x += Math.sign(center.x) * 0.78;
      dir.y *= 0.3;
      const size = part.box.getSize(new T.Vector3()).length();
      const amplitude = Math.min(0.24, 0.035 + size * 0.57) * (center.y > 1.44 || center.y < 0.15 ? 0.24 : 1);
      return { part, box: part.box.clone(), offset: dir.multiplyScalar(amplitude) };
    });
    return (amount: number) => {
      const shift = new T.Vector3();
      for (const { part, box, offset } of parts) {
        shift.copy(offset).multiplyScalar(amount);
        part.box.copy(box).translate(shift);
        for (let i = part.firstVertex; i < part.firstVertex + part.vertices; i++) {
          pos.setXYZ(
            i,
            original[3 * i] + shift.x,
            original[3 * i + 1] + shift.y,
            original[3 * i + 2] + shift.z
          );
        }
      }
      pos.needsUpdate = true;
    };
  }
  let spread: ReturnType<typeof prepareSpread> | undefined;
  let separation = 0;
  function separate(amount: number) {
    if (ghost || amount === separation) return;
    spread ??= prepareSpread();
    spread(amount);
    separation = amount;
  }

  function update(rig: Rig, muscles: boolean, focus: number) {
    region.value = focus;
    eyes.visible = muscles;
    bones.forEach((bone, i) => {
      const joint = rig[atlas.joints[i]];
      bone.position.copy(joint.position);
      bone.quaternion.copy(joint.rotation);
    });
    for (const { mesh, kind } of surfaces)
      mesh.visible = muscles ? !ghost || kind === "muscles" : kind === "bones";
  }
  let picked: { mesh: T.SkinnedMesh; vertex: number } | null = null;
  let currentId = 0;

  // A muscle can be exposed over its bony landmarks by drawing just its
  // index range. No geometry is cut or displaced. Bone isolation removes
  // the remainder of the skeleton. Keep all transforms for phase playback.
  function select(selection?: AtlasSelection | null) {
    const id = selection ? atlas.names.indexOf(selection.name) : 0;
    if (id <= 0) {
      if (currentId) clear();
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
        if (isolated) mesh.visible = !ghost && kind === "bones" && selection?.kind === "muscles";
      }
    }
  }
  function clear() {
    currentId = 0;
    selected.value = 0;
    picked = null;

    for (const { mesh } of surfaces) mesh.geometry.setDrawRange(0, Infinity);
  }
  // Only soft tissue is cut away. Share the same world plane with picking
  // and tiled exports, so a visible bone remains selectable after orbiting.
  let section: T.Plane | null = null;
  function reveal(plane: T.Plane | null) {
    if (section === plane) return;
    section = plane;
    const setPlane = (material: T.Material) => {
      material.clippingPlanes = plane ? [plane] : null;
      material.clipShadows = true;
      material.needsUpdate = true;
    };
    for (const { kind, mesh } of surfaces) if (kind === "muscles") setPlane(mesh.material);
    eyes.traverse((obj) => {
      if (obj instanceof T.Mesh) setPlane(obj.material);
    });
  }
  function identify(ray: T.Raycaster, obstruction?: T.Object3D | null) {
    group.updateMatrixWorld();
    const transforms = bones.map((bone, i) =>
      new T.Matrix4().multiplyMatrices(bone.matrixWorld, skeleton.boneInverses[i])
    );
    const box = new T.Box3(),
      working = new T.Box3();
    const hits: T.Intersection[] = [];
    if (obstruction?.visible) ray.intersectObject(obstruction, true, hits);
    if (eyes.visible) ray.intersectObject(eyes, true, hits);
    for (const { mesh, bounds } of surfaces) {
      if (!mesh.visible) continue;
      const geometry = mesh.geometry;
      const { start, count } = geometry.drawRange;
      try {
        for (const part of bounds) {
          if (part.start < start || part.start >= start + count) continue;
          box.makeEmpty();
          for (const id of part.joints) box.union(working.copy(part.box).applyMatrix4(transforms[id]));
          if (!ray.ray.intersectsBox(box)) continue;
          geometry.setDrawRange(part.start, part.count);
          mesh.raycast(ray, hits);
        }
      } finally {
        geometry.setDrawRange(start, count);
      }
    }
    const hit = hits
      .sort((a, b) => a.distance - b.distance)
      .find(
        ({ object, point }) =>
          !section ||
          !(object instanceof T.Mesh) ||
          !object.material.clippingPlanes ||
          section.distanceToPoint(point) >= 0
      );
    clear();
    if (hit?.face && hit.object instanceof T.SkinnedMesh) {
      picked = { mesh: hit.object, vertex: hit.face.a };
      currentId = selected.value = hit.object.geometry.getAttribute("structure").getX(hit.face.a);
    }
    return atlas.names[selected.value];
  }
  function anchor() {
    if (!picked) return;
    group.updateMatrixWorld();
    return picked.mesh.getVertexPosition(picked.vertex, new T.Vector3());
  }
  return { group, update, identify, clear, anchor, select, landmark, separate, reveal };
}
