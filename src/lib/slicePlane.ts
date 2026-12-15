import * as T from "three";
import { sectionColor } from "./sectionPalette";
import type { Point3 } from "./sectionStudy";
import type { SectionAxis, SectionPart } from "./atlasSection";

export type SlicePlaneConfig = {
  axis: SectionAxis;
  center: Point3;
  cursor?: Point3;
  width: number;
  height: number;
  color: string;
  parts: SectionPart[];
  selected?: string;
  cut: boolean;
};

// All distances here are metres. The 5 cm grid fades one axis at a time
// as the plane turns edge-on, so its foreshortened lines never alias.
const grid = `
  uniform vec3 ink;
  uniform vec2 size;
  uniform float density;
  varying vec2 point;
  void main() {
    vec2 pixel = max(fwidth(point), vec2(.000001));
    vec2 stepSize = .05 / pixel;
    vec2 gridDist = abs(fract(point / .05 + .5) - .5) * stepSize;
    vec2 grid = (1. - smoothstep(vec2(0.), vec2(density), gridDist))
              * smoothstep(vec2(5.), vec2(12.), stepSize);
    vec2 edge = (.5 * size - abs(point)) / pixel / density;
    float nearEdge = min(edge.x, edge.y);
    float corner = (1. - smoothstep(1., 2., nearEdge))
                 * (1. - smoothstep(10., 12., max(edge.x, edge.y)));
    float alpha = .048 + .105 * max(grid.x, grid.y) + .16 * exp(-.5 * nearEdge);
    gl_FragColor = vec4(ink, max(alpha, .83 * corner));
    #include <colorspace_fragment>
  }`;

// Expand one quad per segment in screen space. Native WebGL lines are
// limited to a single device pixel on most mobile and desktop drivers.
const strokes = `
  attribute vec4 ends;
  attribute float style;
  uniform vec4 viewport;
  uniform float density;
  uniform vec3 ink;
  uniform bool behind;
  varying vec4 tone;
  varying vec2 point;
  varying vec2 stroke;
  void main() {
    vec4 a = projectionMatrix * modelViewMatrix * vec4(ends.xy, 0., 1.);
    vec4 b = projectionMatrix * modelViewMatrix * vec4(ends.zw, 0., 1.);
    vec2 delta = (b.xy / b.w - a.xy / a.w) * viewport.zw;
    vec2 tangent = delta / max(length(delta), .00001);
    bool frame = style < .5;
    bool cursor = style > 3.5;
    bool selected = style == 3.;
    float radius = density * (cursor ? .92 : selected ? 1.45 : frame ? .58 : .49);
    float offset = position.y * (radius + .5);
    vec2 shift = offset * vec2(-tangent.y, tangent.x) + (position.x - .5) * .35 * tangent;
    if (cursor) shift += tangent * density * mix(3., 10., position.x);
    gl_Position = cursor ? a : mix(a, b, position.x);
    gl_Position.xy += 2. * shift * gl_Position.w / viewport.zw;
    stroke = vec2(offset, radius);
    point = cursor ? ends.xy : mix(ends.xy, ends.zw, position.x);
    vec3 color = cursor ? vec3(1.) : selected ? vec3(.63, 1., .13) : mix(ink, vec3(1.), style == 2. ? .43 : .035);
    float alpha = selected || cursor ? 1. : frame ? .64 : .84;
    if (behind) alpha *= selected || cursor ? .72 : frame ? .18 : .29;
    tone = vec4(color, alpha);
  }`;

const edges = `
  uniform vec2 size;
  varying vec4 tone;
  varying vec2 point;
  varying vec2 stroke;
  void main() {
    if (any(greaterThan(abs(point), .5 * size + .00001))) discard;
    gl_FragColor = vec4(tone.rgb, tone.a * clamp(stroke.y + .5 - abs(stroke.x), 0., 1.));
    #include <colorspace_fragment>
  }`;

// Section curves have arbitrary winding. Nest each closed ring in the
// smallest surrounding one: odd levels are holes, even levels are solid
// (including islands inside holes). An open chain remains an outline only.
function contains(ring: T.Vector2[], point: T.Vector2) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i],
      b = ring[j];
    if (a.y > point.y !== b.y > point.y && point.x < a.x + ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y))
      inside = !inside;
  }
  return inside;
}

function sectionRings(part: SectionPart) {
  const rings: { loop: T.Vector2[]; holes: T.Vector2[][]; area: number; solid: boolean }[] = [];
  for (const { points, closed } of part.contours) {
    if (!closed || points.length < 6) continue;
    const loop = [];
    for (let i = 0; i < points.length; i += 2) loop.push(new T.Vector2(points[i], points[i + 1]));
    const area = Math.abs(T.ShapeUtils.area(loop));
    if (area > 0) rings.push({ loop, holes: [], area, solid: true });
  }
  rings.sort((a, b) => b.area - a.area);
  for (let i = 1; i < rings.length; i++) {
    const ring = rings[i];
    for (let j = i - 1; j >= 0; j--) {
      const parent = rings[j];
      if (!contains(parent.loop, ring.loop[0])) continue;
      ring.solid = !parent.solid;
      if (parent.solid) parent.holes.push(ring.loop);
      break;
    }
  }
  return rings;
}

// Keep all cut faces in one indexed batch. Preserve the sampler's metre
// coordinates in the buffer, positioning them relative to the frame once.
function createCaps() {
  const geometry = new T.BufferGeometry();
  const material = new T.MeshBasicMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    forceSinglePass: true
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  const tint = new T.Color();
  let vertices: T.InterleavedBuffer;
  let triangles: T.BufferAttribute;
  let count = 0,
    index = 0;

  function update(slice: SlicePlaneConfig, capacity: number, u: number, v: number) {
    mesh.visible = slice.cut;
    if (!slice.cut) return;
    if (!vertices || vertices.count < capacity) {
      if (vertices) geometry.dispose();
      const size = T.MathUtils.ceilPowerOfTwo(capacity);
      vertices = new T.InterleavedBuffer(new Float32Array(size * 6), 6).setUsage(T.DynamicDrawUsage);
      geometry.setAttribute("position", new T.InterleavedBufferAttribute(vertices, 3, 0));
      geometry.setAttribute("color", new T.InterleavedBufferAttribute(vertices, 3, 3));
      // A triangulation with V vertices and H holes uses V + 2H - 2
      // triangles. Every hole contributes at least three vertices.
      triangles = new T.BufferAttribute(new Uint32Array(size * 6), 1).setUsage(T.DynamicDrawUsage);
      geometry.setIndex(triangles);
    }
    count = index = 0;
    for (const part of slice.parts) if (part.name !== slice.selected) fill(part, sectionColor(part));
    if (slice.selected)
      for (const part of slice.parts) if (part.name === slice.selected) fill(part, "#b4ee48");
    mesh.position.set(-u, -v, 0);
    mesh.visible = index > 0;
    geometry.setDrawRange(0, index);
    if (!index) return;
    vertices.clearUpdateRanges();
    vertices.addUpdateRange(0, count * 6);
    vertices.needsUpdate = true;
    triangles.clearUpdateRanges();
    triangles.addUpdateRange(0, index);
    triangles.needsUpdate = true;
  }

  function fill(part: SectionPart, color: string) {
    tint.set(color);
    for (const { loop, holes, solid } of sectionRings(part)) {
      if (!solid) continue;
      const faces = T.ShapeUtils.triangulateShape(loop, holes);
      for (const face of faces) {
        triangles.array[index++] = count + face[0];
        triangles.array[index++] = count + face[1];
        triangles.array[index++] = count + face[2];
      }
      for (const ring of [loop, ...holes]) {
        for (const point of ring) {
          const i = count++ * 6;
          vertices.array[i] = point.x;
          vertices.array[i + 1] = point.y;
          vertices.array[i + 3] = tint.r;
          vertices.array[i + 4] = tint.g;
          vertices.array[i + 5] = tint.b;
        }
      }
    }
  }
  return { mesh, update };
}

export function createSlicePlane(scene: T.Scene) {
  const group = new T.Group();
  group.name = "Section plane";
  group.visible = false;
  const uniforms = {
    ink: { value: new T.Color() },
    size: { value: new T.Vector2() },
    density: { value: 1 },
    viewport: { value: new T.Vector4() }
  };
  const overlay = { transparent: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: true };
  const surface = new T.Mesh(
    new T.PlaneGeometry(),
    new T.ShaderMaterial({
      ...overlay,
      uniforms,
      vertexShader: `
        uniform vec2 size;
        varying vec2 point;
        void main() {
          point = position.xy * size;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: grid
    })
  );

  const geometry = new T.InstancedBufferGeometry();
  geometry.setIndex([0, 1, 2, 2, 3, 0]);
  geometry.setAttribute("position", new T.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3));
  let stream: T.InstancedInterleavedBuffer | undefined;
  function lines(behind: boolean) {
    const mesh = new T.Mesh(
      geometry,
      new T.ShaderMaterial({
        ...overlay,
        uniforms: { ...uniforms, behind: { value: behind } },
        depthFunc: behind ? T.GreaterDepth : T.LessEqualDepth,
        vertexShader: strokes,
        fragmentShader: edges
      })
    );
    // GPU endpoints, not the unit quad, define this geometry's bounds.
    mesh.frustumCulled = false;
    mesh.renderOrder = behind ? 1 : 2;
    return mesh;
  }
  const visible = lines(false);
  const occluded = lines(true);
  surface.onBeforeRender =
    visible.onBeforeRender =
    occluded.onBeforeRender =
      (renderer, _scene, camera) => {
        renderer.getCurrentViewport(uniforms.viewport.value);
        // Keep fine contours readable when the 4K tiles are reduced to a sheet.
        const tiled = camera instanceof T.OrthographicCamera && camera.view?.enabled;
        uniforms.density.value = tiled ? 2.5 : Math.max(1, renderer.getPixelRatio());
      };
  const caps = createCaps();
  group.add(surface, occluded, visible, caps.mesh);
  scene.add(group);

  function update(slice?: SlicePlaneConfig) {
    group.visible = !!slice;
    if (!slice) return;
    const { center, axis, width, height, parts, selected } = slice;
    // Rotate local XY to ZY, XZ or XY, preserving both positive directions.
    group.position.copy(center);
    group.rotation.set(axis === "y" ? Math.PI / 2 : 0, axis === "x" ? -Math.PI / 2 : 0, 0);
    const u = axis === "x" ? center.z : center.x;
    const v = axis === "y" ? center.z : center.y;
    surface.scale.set(width, height, 1);
    uniforms.size.value.set(width, height);
    uniforms.ink.value.set(slice.color);
    // In preview, show a dim trace through intact tissue. Once clipped,
    // display only the intersections physically visible from this side.
    occluded.visible = !slice.cut;

    let capacity = 8;
    for (const part of parts) for (const { points } of part.contours) capacity += points.length / 2;
    caps.update(slice, capacity, u, v);
    if (!stream || stream.count < capacity) {
      if (stream) geometry.dispose();
      const count = T.MathUtils.ceilPowerOfTwo(capacity);
      stream = new T.InstancedInterleavedBuffer(new Float32Array(count * 5), 5, 1);
      stream.setUsage(T.DynamicDrawUsage);
      geometry.setAttribute("ends", new T.InterleavedBufferAttribute(stream, 4, 0));
      geometry.setAttribute("style", new T.InterleavedBufferAttribute(stream, 1, 4));
    }
    const data = stream.array;
    let cursor = 0;
    function segment(x: number, y: number, a: number, b: number, style: number) {
      data[cursor++] = x;
      data[cursor++] = y;
      data[cursor++] = a;
      data[cursor++] = b;
      data[cursor++] = style;
    }
    const w = width / 2,
      h = height / 2;
    // Keep the frame visible even when the plane projects onto a line.
    segment(-w, -h, w, -h, 0);
    segment(w, -h, w, h, 0);
    segment(w, h, -w, h, 0);
    segment(-w, h, -w, -h, 0);
    function outline(part: SectionPart, style: number) {
      for (const { points, closed } of part.contours) {
        if (points.length < 4) continue;
        let j = closed ? points.length - 2 : 0;
        for (let i = closed ? 0 : 2; i < points.length; i += 2) {
          segment(points[j] - u, points[j + 1] - v, points[i] - u, points[i + 1] - v, style);
          j = i;
        }
      }
    }
    for (const part of parts) if (part.name !== selected) outline(part, part.kind === "bones" ? 2 : 1);
    if (selected) for (const part of parts) if (part.name === selected) outline(part, 3);
    // Project each in-plane cursor direction, keeping the reticle a
    // constant screen size when zooming or changing camera elevation.
    const mark = slice.cursor ?? center;
    const x = (axis === "x" ? mark.z : mark.x) - u;
    const y = (axis === "y" ? mark.z : mark.y) - v;
    segment(x, y, x + 1, y, 4);
    segment(x, y, x - 1, y, 4);
    segment(x, y, x, y + 1, 4);
    segment(x, y, x, y - 1, 4);
    geometry.instanceCount = cursor / 5;
    stream.clearUpdateRanges();
    stream.addUpdateRange(0, cursor);
    stream.needsUpdate = true;
  }

  function dispose() {
    scene.remove(group);
    surface.geometry.dispose();
    surface.material.dispose();
    geometry.dispose();
    visible.material.dispose();
    occluded.material.dispose();
    caps.mesh.geometry.dispose();
    caps.mesh.material.dispose();
  }
  return { update, dispose };
}
