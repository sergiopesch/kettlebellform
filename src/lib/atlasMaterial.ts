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
  vec4 ground = grain(mm*.074);
  // The packed coordinates are distances in metres. Scale to mm for
  // a consistent bundle width in both large and small structures.
  // Follow the broader PCA axis across the muscle, with a second
  // projection through the thickness to catch the wrapping flanks.
  vec2 st = mm + vec2(1.65,2.13)*ground.ra;
  vec4 bundle = grain(st.yx*vec2(.26,.075));
  vec4 strand = grain(st.yx*vec2(1.13,.121));
  vec4 wrap = grain(st*vec2(1.27,.63));
  vec4 silk = grain(st.yx*vec2(2.41,.37));
  vec4 micro = grain(st*vec2(1.85,3.68));
  // PCA coordinates are centred within each structure. Near its
  // edges, the axis through the thickness carries more surface detail.
  float flank = .19 + .20*smoothstep(.32,.98,mm.y*mm.y/(dot(mm,mm)+9.));
  float ridges = mix(1.05*strand.r + .70*silk.r,1.67*wrap.r,flank);
  float relief = .21*ground.r + .48*bundle.r + ridges + .45*micro.r;
  float connective = smoothstep(.03,.94,surface.x + relief*.22);
  vec2 slope = vec2(flank*.69*wrap.g,(1.-flank)*(.58*strand.g + .43*silk.g) + .135*bundle.g)
             * (1.-.58*connective);
  slope += .17*micro.gb;
  vec3 belly = mix(vec3(.185,.009,.012),vec3(.478,.047,.03),
      .51 + .28*sin(surface.w*4.1) + .28*ground.a);
  vec3 tendon = mix(vec3(.47,.33,.215),vec3(.903,.845,.716),.63 + .49*strand.a);
  vec3 tint = mix(belly,tendon,connective);
  float fascia = smoothstep(.16,.44,bundle.a) * smoothstep(-.14,.41,strand.a);
  tint += vec3(.18,.112,.085)*fascia*(1.-connective);
  tint *= max(.20,1.0 + relief*(1.-.64*connective));
  if (region>0.0) {
    float emphasis = 1.-.55*connective;
    if (abs(surface.y-region)<.25) tint = mix(tint,vec3(.47,.93,.068)*(1.0+relief*.75),emphasis);
    else if (abs(surface.y-region-1.0)<.25) tint = mix(tint,vec3(.10,.43,.99)*(1.0+relief*.75),emphasis);
    else tint *= .52;
  }
`;

const boneSurface = `
  // Cool, smooth cartilage gives way to mottled, porous cortical bone.
  vec2 mm = transverse * 1000.0;
  vec4 ground = grain(grainPlane * 101.);
  vec4 grainy = grain(grainPlane * 512.);
  vec4 pores = grain(mm*1.81 + grainy.ra*.72);
  float connective = smoothstep(.04,.93,surface.x);
  float pits = smoothstep(.17,.43,pores.a)*smoothstep(-.22,.16,grainy.r);
  vec2 slope = (.21*pores.gb)*(1.-.84*connective);
  float relief = (.16*ground.r + .165*grainy.r + .18*pores.r - .29*pits)*(1.-.86*connective);
  vec3 cortex = mix(vec3(.49,.336,.204),vec3(.835,.728,.556),.61+.31*ground.a);
  vec3 tint = mix(cortex,vec3(.39,.56,.64),connective) * (1.+relief);
`;

export function tissueMaterial(
  bone: boolean,
  region: T.IUniform<number>,
  selected: T.IUniform<number>,
  secondary: T.IUniform<number> = { value: 0 }
) {
  const material = new T.MeshStandardMaterial({
    roughness: bone ? 0.62 : 0.5,
    side: T.DoubleSide
  });
  const texture = tissueTexture();
  material.addEventListener("dispose", () => texture.dispose());
  material.customProgramCacheKey = () => (bone ? "osseous" : "muscle");
  material.onBeforeCompile = (shader) => {
    shader.uniforms.region = region;
    shader.uniforms.selected = selected;
    shader.uniforms.secondary = secondary;
    shader.uniforms.tissueMap = { value: texture };
    const varyings =
      "varying vec4 surface; varying vec2 transverse;\n" + (bone ? "varying vec2 grainPlane;\n" : "");
    shader.vertexShader =
      varyings +
      "attribute vec3 tissue; attribute float structure;\n" +
      shader.vertexShader
        // Both surface streams store exactly two influences. Avoid the two
        // unused matrix texture lookups, and a third on rigid vertices.
        // The stock skinning chunks still transform normals and positions.
        .replace(
          "#include <skinbase_vertex>",
          `#ifdef USE_SKINNING
            mat4 boneMatX = getBoneMatrix(skinIndex.x);
            mat4 boneMatY = mat4(0.);
            if (skinWeight.y > 0.) boneMatY = getBoneMatrix(skinIndex.y);
            const mat4 boneMatZ = mat4(0.);
            const mat4 boneMatW = mat4(0.);
          #endif`
        )
        .replace(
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
      `uniform float region; uniform float selected; uniform float secondary;
       uniform sampler2D tissueMap;
       vec4 grain(vec2 st) {
         return texture2D(tissueMap, (st + surface.w) / ${size}.0) - .5;
       }
      ` +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
        ${bone ? boneSurface : muscle}
        // Preserve the tendon or cartilage transition through both pin colours.
        float pinWeight = 1.-.44*connective;
        if (selected > 0.0 && abs(surface.w-selected) < .25)
          tint = mix(tint,vec3(.56,.98,.07)*(1.+relief*.65),pinWeight);
        else if (secondary > 0.0 && abs(surface.w-secondary) < .25)
          tint = mix(tint,vec3(.130,.658,.956)*(1.+relief*.65),pinWeight);
        float occlusion = mix(.14,1.0,pow(surface.z, .82));
        diffuseColor.rgb = tint * occlusion;
      `
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
      roughnessFactor = clamp(roughnessFactor - ${bone ? 0.27 : 0.092}*connective - relief*.117,.32,.74);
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
