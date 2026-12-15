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
import motionUrl from "../assets/motion.bin?url";

type Atlas = ReturnType<typeof decodeAtlas>;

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

// For software WebGL playback, share the original tissue, occlusion and highlight data,
// with the studio lights evaluated per vertex and the atlas' two influences.
function playbackMaterial(bone: boolean) {
  return new ShaderMaterial({
    side: DoubleSide,
    clipping: true,
    uniforms: { region: { value: 0 } },
    vertexShader: `
      #include <skinning_pars_vertex>
      #include <clipping_planes_pars_vertex>
      attribute vec3 tissue;
      attribute float structure;
      uniform float region;
      varying vec3 colorOut;
      void main(){
        mat4 skin = skinWeight.x * getBoneMatrix(skinIndex.x) + skinWeight.y * getBoneMatrix(skinIndex.y);
        skin = bindMatrixInverse * skin * bindMatrix;
        vec4 mvPosition = modelViewMatrix * skin * vec4(position,1.);
        gl_Position = projectionMatrix * mvPosition;
        #include <clipping_planes_vertex>
        vec3 n = normalize(mat3(modelMatrix) * mat3(skin) * normal);
        float key = max(0.,dot(n,vec3(-.334,.687,.647)));
        float rim = max(0.,dot(n,vec3(.289,.405,-.868)));
        float edge = max(0.,dot(n,vec3(.905,.302,.302)));
        vec3 light = .22 + .09 * n.y + vec3(1.04,.94,.80)*key + vec3(.60,.90,1.30)*rim + vec3(.46,.36,.32)*edge;
        float tendon = smoothstep(.06,.94,tissue.x/255.);
        ${
          bone
            ? `vec3 tint = mix(vec3(.745,.621,.469),vec3(.425,.57,.62),tendon);`
            : `vec3 tissueColor = mix(vec3(.25,.016,.014),vec3(.535,.071,.048),.48+.25*sin(structure*4.1));
         vec3 tint = mix(tissueColor,vec3(.805,.697,.568),tendon);
         if(region>0.0){
           if (abs(tissue.y-region)<.25) tint=vec3(.47,.93,.068);
           else if (abs(tissue.y-region-1.0)<.25) tint=vec3(.10,.43,.99);
           else tint*=.52;
         }`
        }
        colorOut = tint * light * mix(.17,1.,pow(tissue.z/255.,.82));
      }
    `,
    fragmentShader: `
      #include <clipping_planes_pars_fragment>
      varying vec3 colorOut;
      void main(){
        #include <clipping_planes_fragment>
        gl_FragColor = vec4(colorOut,1.);
        #include <colorspace_fragment>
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
    // Share the original GPU buffers, including bone weights, fibre UVs and
    // the position stream moved by Explode. Only the index buffers differ.
    for (const [name, attribute] of Object.entries(geometry.attributes)) view.setAttribute(name, attribute);
    return view;
  });
  const targets: {
    mesh: Mesh;
    full: BufferGeometry;
    filtered?: boolean;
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
      let filtered = false;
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
        filtered = atlas.surfaces[i].kind === "muscles";
        if (!node.material.transparent) light = playbackMaterial(atlas.surfaces[i].kind === "bones");
      } else {
        view = motionShape(node.geometry);
        if (!view) return;
        geometries.add(view);
      }
      targets.push({ mesh: node, full: node.geometry, view, material: node.material, light, filtered });
    });
  }
  return {
    draw(render: () => void, region: number, study = false) {
      // Never leak playback topology into picks, isolation or 4K exports.
      try {
        for (const target of targets) {
          // Use the filtered muscle index stream and retain the two study
          // colours on the skeleton even as the model moves.
          if (study && target.filtered) continue;
          const { mesh, view, light, material } = target;
          target.full = mesh.geometry;
          mesh.geometry = view;
          if (light && !study) {
            light.uniforms.region.value = region;
            light.clippingPlanes = material.clippingPlanes;
            mesh.material = light;
          }
        }
        render();
      } finally {
        for (const { mesh, full, filtered, material } of targets) {
          if (study && filtered) continue;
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
