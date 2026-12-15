import {
  BufferAttribute,
  BufferGeometry,
  Mesh,
  SkinnedMesh,
  SphereGeometry,
  TubeGeometry,
  TorusGeometry,
  ShaderMaterial,
  DoubleSide,
  type Group,
  type Material
} from "three";
import type { decodeAtlas } from "./atlas";
import { attachExplosion } from "./explode";
import motionUrl from "../assets/motion.bin?url";

type Atlas = ReturnType<typeof decodeAtlas>;

// Some mobile GPUs miss several refreshes per draw with the full atlas.
// Only request the optional movement mesh after sustained slow playback.
// A single shader compile, a 30 Hz display or a pause should not trigger it.
export function slowPlayback() {
  let previous = 0;
  let missed = 0;
  return (now: number, continuous: boolean) => {
    const interval = now - previous;
    const late = continuous && previous > 0 && interval > 42;
    previous = continuous ? now : 0;
    missed = late ? missed + 1 : 0;
    return missed >= 6;
  };
}

// The playback file contains one short local index stream per structure,
// following the order of the atlas. Never index outside the matching part.
export function decodeMotion(atlas: Atlas, buffer: ArrayBuffer) {
  const headerBytes = new DataView(buffer).getUint32(0, true);
  const data = new Uint16Array(buffer, 4 + headerBytes + (headerBytes % 2));
  let offset = 0;
  const indices = atlas.surfaces.map(({ bounds }) => {
    const result = new Uint32Array(data.length);
    let length = 0;
    for (const { firstVertex, vertices, count } of bounds) {
      const size = data[offset++];
      if (!size || size % 3 || size > count || offset + size > data.length)
        throw new Error("Invalid playback mesh");
      const end = offset + size;
      while (offset < end) {
        const local = data[offset++];
        if (local >= vertices) throw new Error("Invalid structure index");
        result[length++] = firstVertex + local;
      }
    }
    return result.slice(0, length);
  });
  if (offset !== data.length) throw new Error("Unexpected playback data");
  return indices;
}

export async function loadMotion(atlas: Atlas, signal: AbortSignal) {
  const response = await fetch(motionUrl, { signal });
  if (!response.ok || !response.body) throw new Error("Playback mesh unavailable");
  const decoded = response.body.pipeThrough(new DecompressionStream("gzip"));
  return decodeMotion(atlas, await new Response(decoded).arrayBuffer());
}

// Software playback uses the studio light directions and linear diffuse
// irradiance (including the 1/π Lambert factor). Evaluate illumination and
// the canvas sRGB transfer per vertex so the fragment work stays small.
// The two transverse fibre bands travel with the same UVs as the still.
function playbackMaterial(bone: boolean) {
  const strands = bone ? "" : "varying vec2 strands;";
  return new ShaderMaterial({
    side: DoubleSide,
    clipping: true,
    uniforms: { region: { value: 0 } },
    vertexShader: `
      #include <skinning_pars_vertex>
      #include <clipping_planes_pars_vertex>
      #include <colorspace_pars_fragment>
      attribute vec3 tissue;
      attribute float structure;
      uniform float region;
      varying vec3 colorOut;
      ${strands}
      const vec3 keyDir = vec3(-.334,.687,.647);
      const vec3 rimDir = vec3(.289,.405,-.868);
      const vec3 edgeDir = vec3(.905,.302,.302);
      float highlight(vec3 n, vec3 halfway) {
        return pow(max(0.,dot(n,normalize(halfway))),24.);
      }
      void main(){
        mat4 skin = getBoneMatrix(skinIndex.x);
        if (skinWeight.y > 0.) skin = skinWeight.x * skin + skinWeight.y * getBoneMatrix(skinIndex.y);
        skin = bindMatrixInverse * skin * bindMatrix;
        vec4 posed = skin * vec4(position,1.);
        ${bone ? "" : "posed.xyz += explosionShift(structure);"}
        vec4 mvPosition = modelViewMatrix * posed;
        gl_Position = projectionMatrix * mvPosition;
        #include <clipping_planes_vertex>
        vec3 n = normalize(mat3(modelMatrix) * mat3(skin) * normal);
        float key = max(0.,dot(n,keyDir));
        float rim = max(0.,dot(n,rimDir));
        float edge = max(0.,dot(n,edgeDir));
        vec3 sky = mix(vec3(.097,.071,.064),vec3(.260,.297,.325),.5 + .5*n.y);
        vec3 light = sky + vec3(1.034,.936,.794)*key + vec3(.595,.896,1.305)*rim + vec3(.462,.362,.311)*edge;
        // Orthographic camera. The direction to the eye is constant over the model.
        vec3 view = vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);
        float spec = key * highlight(n,keyDir + view) + rim * highlight(n,rimDir + view)
                   + .5 * edge * highlight(n,edgeDir + view);
        float tendon = smoothstep(.06,.94,tissue.x/255.);
        ${
          bone
            ? `vec3 tint = mix(vec3(.715,.620,.481),vec3(.39,.56,.64),tendon);`
            : `strands = vec2(uv.y + .15*uv.x, uv.y - .06*uv.x) * vec2(118.,315.) + structure;
        vec3 tissueColor = mix(vec3(.206,.014,.016),vec3(.51,.049,.034),.51+.28*sin(structure*4.1));
        vec3 tint = mix(tissueColor,vec3(.775,.687,.605),tendon);
        if(region>0.0){
          float emphasis = 1.-.55*tendon;
          if (abs(tissue.y-region)<.25) tint=mix(tint,vec3(.47,.93,.068),emphasis);
          else if (abs(tissue.y-region-1.0)<.25) tint=mix(tint,vec3(.10,.43,.99),emphasis);
          else tint*=.52;
        }`
        }
        vec3 lit = tint * light * mix(.14,1.,pow(tissue.z/255.,.82)) + vec3(.095,.11,.125) * spec;
        float grazing = clamp(1. - abs(dot(view,n)), 0., 1.);
        lit += vec3(.026,.025,.022) * grazing * grazing;
        colorOut = sRGBTransferOETF(vec4(lit,1.)).rgb;
      }
    `,
    fragmentShader: `
      #include <clipping_planes_pars_fragment>
      varying vec3 colorOut;
      ${strands}
      void main(){
        #include <clipping_planes_fragment>
        gl_FragColor = vec4(colorOut,1.);
        ${
          bone
            ? ""
            : `// Fade before a ridge spans less than two pixels to prevent shimmer.
        vec2 visible = 1. - smoothstep(vec2(.18),vec2(.5),fwidth(strands));
        vec2 ridge = abs(fract(strands)-.5)-.25;
        gl_FragColor.rgb *= 1. + dot(visible*ridge,vec2(.36,.62));`
        }
      }
    `
  });
}

// The cast bell, handle and schematic eyes otherwise contribute almost as
// many triangles as the moving atlas. Keep the same radii and trajectories.
function motionShape(source: BufferGeometry) {
  if (source instanceof SphereGeometry) {
    const { radius } = source.parameters;
    return radius > 0.02 ? new SphereGeometry(radius, 24, 16) : new SphereGeometry(radius, 8, 6);
  }
  if (source instanceof TubeGeometry) {
    const { path, radius, tubularSegments } = source.parameters;
    return new TubeGeometry(path, Math.ceil(tubularSegments / 2), radius, 8);
  }
  if (source instanceof TorusGeometry) {
    const { radius, tube } = source.parameters;
    return new TorusGeometry(radius, tube, 6, 24);
  }
}

export function motionView(atlas: Atlas, indices: Uint32Array[], groups: Group[]) {
  const surfaces = atlas.surfaces.map(({ geometry }, i) => {
    const view = new BufferGeometry();
    view.setIndex(new BufferAttribute(indices[i], 1));
    // Share the original GPU buffers, including bone weights, fibre UVs
    // and corrective positions. Only the index buffers differ.
    for (const [name, attribute] of Object.entries(geometry.attributes)) view.setAttribute(name, attribute);
    return view;
  });
  const targets: {
    mesh: Mesh;
    full: BufferGeometry;
    view: BufferGeometry;
    material: Material;
    light?: ShaderMaterial;
  }[] = [];
  const geometries = new Set(surfaces);
  for (const group of groups) {
    group.traverse((node) => {
      if (!(node instanceof Mesh) || Array.isArray(node.material)) return;
      let view: BufferGeometry | undefined;
      let light: ShaderMaterial | undefined;
      if (node instanceof SkinnedMesh) {
        const i = surfaces.findIndex(
          (geometry) => geometry.getAttribute("structure") === node.geometry.getAttribute("structure")
        );
        if (i === -1) return;
        view = surfaces[i];
        // A comparison pose has independent corrective positions.
        if (view.getAttribute("position") !== node.geometry.getAttribute("position")) {
          const comparison = new BufferGeometry().setIndex(view.index);
          for (const [name, attr] of Object.entries((node.geometry as BufferGeometry).attributes))
            comparison.setAttribute(name, attr);
          geometries.add(comparison);
          view = comparison;
        }
        if (!node.material.transparent) {
          const bone = atlas.surfaces[i].kind === "bones";
          light = playbackMaterial(bone);
          if (!bone) attachExplosion(light, node.material);
        }
      } else {
        view = motionShape(node.geometry);
        if (!view) return;
        geometries.add(view);
      }
      targets.push({ mesh: node, full: node.geometry, view, material: node.material, light });
    });
  }
  return {
    draw(render: () => void, region: number, study = false) {
      // Never leak playback topology into picks, isolation or 4K exports.
      try {
        for (const target of targets) {
          const { mesh, view, light, material } = target;
          target.full = mesh.geometry;
          // A finite range already isolates specific structures. Replacing
          // either layer would restore hidden muscles or the whole skeleton.
          if (Number.isFinite(mesh.geometry.drawRange.count)) continue;
          mesh.geometry = view;
          if (light && !study) {
            light.uniforms.region.value = region;
            light.clippingPlanes = material.clippingPlanes;
            mesh.material = light;
          }
        }
        render();
      } finally {
        for (const { mesh, full, material } of targets) {
          mesh.geometry = full;
          mesh.material = material;
        }
      }
    },
    dispose() {
      for (const geometry of geometries) geometry.dispose();
      for (const { light } of targets) light?.dispose();
    }
  };
}
