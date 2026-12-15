import * as T from "three";

// A repeatable height field with precomputed central differences. Hardware
// mipmapping filters both colour and slope as the model moves away from
// the camera. The same tiny tile supplies several scales of surface detail.
const size = 128;
function tissueTexture() {
  const texels = new Uint8Array(4 * size * size);
  let seed = 97;
  for (let i = 0; i < texels.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    texels[i] = seed >>> 24;
    texels[i + 3] = (seed >>> 16) & 255;
  }
  const at = (x: number, y: number) => texels[4 * (((x + size) % size) + size * ((y + size) % size))];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = 4 * (x + size * y);
      texels[i + 1] = 127.5 + (at(x + 1, y) - at(x - 1, y)) / 2;
      texels[i + 2] = 127.5 + (at(x, y + 1) - at(x, y - 1)) / 2;
    }
  }
  const texture = new T.DataTexture(texels, size, size);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.magFilter = T.LinearFilter;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

// The packed UVs are transverse distances in the unposed mesh. Texture
// variation across this plane runs along the muscle instead of swimming
// over the posed surface. Bright connective tissue follows the vertex
// fractions extracted from the original atlas.
const muscle = `
  vec2 mm = transverse * 1000.0;
  vec4 ground = grain(mm*.12);
  vec2 st = mm + vec2(1.4,-.92)*ground.ra;
  vec4 bundle = grain(st*.35);
  vec4 strand = grain(st*1.15);
  vec4 fine = grain(st*2.45);
  float relief = .25*ground.r + .4*bundle.r + .75*strand.r + .7*fine.r;
  float connective = smoothstep(.03,.94,surface.x + strand.r*.16 + bundle.r*.11);
  vec2 slope = (.09*bundle.gb + .25*strand.gb + .24*fine.gb) * (1.-.48*connective);
  vec3 belly = mix(vec3(.25,.016,.014),vec3(.535,.071,.048),
      .48 + .26*sin(surface.w*4.1) + .22*ground.a);
  vec3 tendon = mix(vec3(.55,.395,.285),vec3(.92,.833,.695),.69 + .44*strand.a);
  vec3 tint = mix(belly,tendon,connective);
  tint += vec3(.16,.084,.062)*smoothstep(.18,.43,bundle.a)*(1.-connective);
  tint *= 1.0 + relief*(1.-.55*connective);
  if (region>0.0) {
    if (abs(surface.y-region)<.25) tint = vec3(.47,.93,.068) * (1.0+relief*.75);
    else if (abs(surface.y-region-1.0)<.25) tint = vec3(.10,.43,.99) * (1.0+relief*.75);
    else tint *= .52;
  }
`;

const boneSurface = `
  // Vary the ivory along and across the shaft. Keep articular tissue
  // cooler, smoother and less porous than the adjacent bone.
  vec2 mm = transverse * 1000.0;
  vec4 ground = grain(grainPlane * 127.);
  vec4 grainy = grain(grainPlane * 723.);
  vec4 pores = grain(mm*2.08);
  float connective = smoothstep(.06,.94,surface.x);
  vec2 slope = (.095*pores.gb)*(1.-.78*connective);
  float relief = (.089*ground.r + .141*grainy.r + .23*pores.r)*(1.-.82*connective);
  vec3 tint = mix(vec3(.745,.621,.469),vec3(.425,.57,.62),connective) * (1.+relief);
`;

export function tissueMaterial(bone: boolean, region: T.IUniform<number>, selected: T.IUniform<number>) {
  const material = new T.MeshStandardMaterial({
    roughness: bone ? 0.57 : 0.49,
    side: T.DoubleSide
  });
  const texture = tissueTexture();
  material.addEventListener("dispose", () => texture.dispose());
  material.customProgramCacheKey = () => (bone ? "osseous" : "muscle");
  material.onBeforeCompile = (shader) => {
    shader.uniforms.region = region;
    shader.uniforms.selected = selected;
    shader.uniforms.tissueMap = { value: texture };
    const varyings =
      "varying vec4 surface; varying vec2 transverse;\n" + (bone ? "varying vec2 grainPlane;\n" : "");
    shader.vertexShader =
      varyings +
      "attribute vec3 tissue; attribute float structure;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        surface = vec4(tissue.x / 255.0, tissue.y, tissue.z / 255.0, structure);
        ${
          bone
            ? `transverse = position.xz + position.y * vec2(.85,-.51);
                    grainPlane = position.yz + position.x * vec2(-.53,.68);`
            : "transverse = uv;"
        }`
      );
    shader.fragmentShader =
      varyings +
      `uniform float region; uniform float selected; uniform sampler2D tissueMap;
       vec4 grain(vec2 st) {
         return texture2D(tissueMap, (st + surface.w) / ${size}.0) - .5;
       }
      ` +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
        ${bone ? boneSurface : muscle}
        if (selected > 0.0 && abs(surface.w-selected) < .25) tint = vec3(.56,.98,.07)*(1.+relief*.65);
        float occlusion = mix(.14,1.0,pow(surface.z, .82));
        diffuseColor.rgb = tint * occlusion;
      `
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
      roughnessFactor = clamp(roughnessFactor - .094*connective - relief*.09,.33,.66);
      `
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
        // Project the filtered texture slope into view space, keeping
        // highlights stable even at grazing angles and under magnification.
        vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
        vec3 r1 = cross(dy,normal), r2 = cross(normal,dx);
        float area = dot(dx,r1);
        vec3 detail = dot(dFdx(transverse),slope)*r1 + dot(dFdy(transverse),slope)*r2;
        normal = normalize(normal - sign(area)*detail/max(abs(area),1e-9));
      `
        );
  };
  return material;
}
