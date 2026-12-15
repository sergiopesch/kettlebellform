import {
  DataTexture,
  FloatType,
  MeshDepthMaterial,
  RGBADepthPacking,
  RGBAFormat,
  SkinnedMesh,
  Vector3,
  type Bone,
  type BufferGeometry,
  type Material,
  type ShaderMaterial
} from "three";

export type ExplodeRegion = "all" | "shoulders" | "arms" | "torso" | "hips" | "legs";
type Segment = "torso" | "scapula" | "shoulder" | "elbow" | "hips" | "hip" | "knee";
type Compartment = [
  names: RegExp,
  region: Exclude<ExplodeRegion, "all">,
  segment: Segment,
  lateral: number,
  anterior: number,
  superior?: number
];

// Illustration offsets at full spread in mm, mirrored across the midline.
// One path per anatomical compartment. Deep layers travel a shorter distance
// and superficial layers lift first. Leave the fingers wrapped around the
// handle, the feet on the ground and all small facial structures together.
const compartments: Compartment[] = [
  [/part of deltoid/, "shoulders", "scapula", 183, 0, 22],
  [/part of trapezius/, "shoulders", "torso", 42, -118, 12],
  [/^Supraspinatus/, "shoulders", "scapula", 52, -20, 57],
  [/^Subscapularis/, "shoulders", "scapula", 46, 39],
  [/^(Infraspinatus|Teres minor)/, "shoulders", "scapula", 69, -69],
  [/^(Rhomboid|Teres major|Levator scapulae)/, "shoulders", "torso", 29, -48],
  [/biceps brachii/, "arms", "shoulder", 96, 101],
  [/Medial head of triceps/, "arms", "shoulder", 44, -48],
  [/triceps brachii/, "arms", "shoulder", 107, -98],
  [/^(Brachialis|Coracobrachialis)/, "arms", "shoulder", 42, 51],
  [/^(Brachioradialis|Extensor carpi radialis)/, "arms", "elbow", 78, 8],
  [/^(Anconeus|Supinator)/, "arms", "elbow", 35, -14],
  // Long digital tendons share the forearm meshes. Keep their paths close
  // to the grip so the fingertips stay legible through wrist rotation.
  [
    /extensor carpi ulnaris|^Extensor (digitorum$|digiti minimi|indicis|pollicis)|^Abductor pollicis longus/i,
    "arms",
    "elbow",
    23,
    -21
  ],
  [/^Flexor (digitorum profundus|pollicis longus)|pronator/i, "arms", "elbow", 12, 11],
  [/flexor (carpi|digitorum superficialis)|^Palmaris longus/i, "arms", "elbow", 18, 23],
  [/pectoralis major/, "torso", "torso", 113, 158],
  [/^Pectoralis minor/, "torso", "torso", 49, 78],
  [/^Latissimus dorsi/, "torso", "torso", 126, -129],
  [/^Rectus abdominis|^Linea alba|^Pyramidalis/, "torso", "torso", 0, 149],
  [/^External abdominal oblique/, "torso", "torso", 131, 74],
  [/^Internal abdominal oblique/, "torso", "torso", 87, 51],
  [/^Transversus abdominis/, "torso", "torso", 44, 25],
  [/^Serratus anterior/, "torso", "torso", 105, 4],
  [/intercostal muscles/, "torso", "torso", 31, 4],
  [
    /^(Iliocostalis|Longissimus|Spinalis|Semispinalis) (thoracis|lumborum)|^Serratus posterior|thoracolumbar fascia/,
    "torso",
    "torso",
    31,
    -75
  ],
  [/^Gluteus maximus/, "hips", "hips", 125, -148],
  [/^Gluteus medius/, "hips", "hips", 111, -58],
  [/^Gluteus minimus/, "hips", "hips", 58, -23],
  [/^Piriformis|^Quadratus femoris|^Obturator|gemellus/, "hips", "hips", 32, -50],
  [/^Iliacus|^Psoas major/, "hips", "hips", 29, 51],
  [/^Tensor fasciae latae|^Iliotibial/, "hips", "hip", 161, 20],
  [/^Adductor (brevis|longus|minimus|magnus)|^Pectineus|^Gracilis/, "hips", "hip", -33, 28],
  [/^Sartorius|^Rectus femoris/, "legs", "hip", 46, 151],
  [/^Vastus intermedius/, "legs", "hip", 21, 55],
  [/^Vastus medialis/, "legs", "hip", -21, 94],
  [/^Vastus lateralis/, "legs", "hip", 113, 57],
  [/biceps femoris/, "legs", "hip", 67, -108],
  [/^Semi(membranosus|tendinosus)/, "legs", "hip", -8, -91],
  [/gastrocnemius|^Calcaneal tendon/, "legs", "knee", 29, -99],
  [/^Soleus|^Plantaris/, "legs", "knee", 18, -53],
  [/^Tibialis posterior|^Flexor (digitorum|hallucis) longus/, "legs", "knee", 22, -26],
  [/^Tibialis anterior|^Extensor (digitorum|hallucis) longus/, "legs", "knee", 16, 71],
  [/^Fibularis/, "legs", "knee", 75, 0]
];

// Offset the final *posed* point. Translating rest vertices instead would
// send each end of a two-joint muscle in a different direction as it bends.
// The lookup shares the existing integer structure ID. One RGBA texel per
// part keeps the attribute layout and number of draw calls unchanged.
const lookup = `
  uniform highp sampler2D exploded;
  vec3 explosionShift(float part) {
    return texelFetch(exploded, ivec2(int(part), 0), 0).xyz;
  }
`;

const textures = new WeakMap<Material, DataTexture>();

export function attachExplosion(playback: ShaderMaterial, full: Material) {
  const texture = textures.get(full);
  if (!texture) throw new Error("Missing muscle displacement texture");
  playback.uniforms.exploded = { value: texture };
  playback.vertexShader = lookup + playback.vertexShader;
}

function applyOffsets(material: Material, texture: DataTexture, hasStructure: boolean) {
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + "-explode";
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.exploded = { value: texture };
    shader.vertexShader =
      lookup +
      (hasStructure ? "" : "attribute float structure;\n") +
      shader.vertexShader.replace(
        "#include <skinning_vertex>",
        "#include <skinning_vertex>\ntransformed += explosionShift(structure);"
      );
  };
}

export class MuscleMesh extends SkinnedMesh<BufferGeometry, Material> {
  private readonly data: Float32Array;
  private readonly texture: DataTexture;
  private readonly paths: {
    id: number;
    region: ExplodeRegion;
    bone: Bone;
    vector: Vector3;
    lead: number;
  }[] = [];
  private readonly point = new Vector3();
  private amount = 0;
  private region: ExplodeRegion = "all";

  constructor(
    geometry: BufferGeometry,
    material: Material,
    names: string[],
    parts: { id: number }[],
    joints: readonly string[],
    bones: Bone[]
  ) {
    super(geometry, material);
    this.data = new Float32Array(names.length * 4);
    this.texture = new DataTexture(this.data, names.length, 1, RGBAFormat, FloatType);
    this.texture.needsUpdate = true;
    textures.set(material, this.texture);
    applyOffsets(material, this.texture, !material.transparent);
    if (!material.transparent) {
      this.customDepthMaterial = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
      applyOffsets(this.customDepthMaterial, this.texture, false);
    }
    material.addEventListener("dispose", () => {
      this.texture.dispose();
      this.customDepthMaterial?.dispose();
    });
    for (const { id } of parts) {
      const [name, side] = names[id].split(" · ");
      const route = compartments.find(([pattern]) => pattern.test(name));
      if (!route) continue;
      const [, region, segment, lateral, anterior, superior = 0] = route;
      const joint = segment === "hips" || segment === "torso" ? segment : segment + side[0];
      const bone = bones[joints.indexOf(joint)];
      const vector = new Vector3(side === "Right" ? -lateral : lateral, superior, anterior).multiplyScalar(
        0.001
      );
      this.paths.push({ id, region, bone, vector, lead: Math.min(1, vector.length() / 0.16) });
    }
  }

  separate(amount: number, region: ExplodeRegion = "all") {
    if (amount === this.amount && region === this.region) return;
    this.amount = amount;
    this.region = region;
    this.data.fill(0);
    if (amount) this.poseOffsets();
    else this.texture.needsUpdate = true;
  }

  poseOffsets() {
    if (!this.amount) return;
    const { point, amount } = this;
    for (const path of this.paths) {
      if (this.region !== "all" && path.region !== this.region) continue;
      const scale = amount * (0.53 + 0.47 * (path.lead + (1 - path.lead) * amount));
      point.copy(path.vector).applyQuaternion(path.bone.quaternion).multiplyScalar(scale);
      point.toArray(this.data, 4 * path.id);
    }
    this.texture.needsUpdate = true;
  }

  offset(id: number, out: Vector3) {
    return out.fromArray(this.data, 4 * id);
  }

  nativePosition(index: number, target: Vector3) {
    return super.getVertexPosition(index, target);
  }

  override getVertexPosition(index: number, target: Vector3) {
    this.nativePosition(index, target);
    if (this.amount) {
      const i = this.geometry.getAttribute("structure").getX(index) * 4;
      target.x += this.data[i];
      target.y += this.data[i + 1];
      target.z += this.data[i + 2];
    }
    return target;
  }
}
