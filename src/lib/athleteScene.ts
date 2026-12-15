import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as T from "three";
import { createAtlas, loadAtlas, type AtlasSelection } from "./atlas";
import { loadMotion, motionView, slowPlayback } from "./motionLod";
import { createSectionScene } from "./sectionScene";
import type { SectionSettings } from "./sectionStudy";
import { renderPosePng } from "./poseExport";
import athleteUrl from "../assets/athlete.glb?url";
import type { AnatomyLayerState } from "../types";
import type { MotionSample, Rep } from "./repReview";
import { movementRig, jointSample, type JointFocus } from "./movementRig";
import { stepAt, type Movement } from "./movements";
import type { Dissection } from "./studyFocus";
import type { ExplodeRegion } from "./explode";
import { regions, studyFraming } from "./studyLink";
import { facing, solveRig, type BindPose, type Rig } from "./athleteRig";

type Joint = keyof BindPose;
const lime = 0xc1fa55;
const ice = 0x8ac7ff;

export type SceneFrame = {
  mode?: "muscles" | "skeleton" | "athlete";
  playing?: boolean;
  selection?: AtlasSelection | null;
  sample?: MotionSample;
  study?: Dissection;
  slice?: SectionSettings;
  follow?: string | Dissection;
  area?: ExplodeRegion;

  layers: AnatomyLayerState;
  rep?: Rep;
  compare?: MotionSample | null;
  example?: boolean;
  attempt?: number | null;
  region?: "Hinge" | "Core" | "Shoulders";
} & (
  | { pose: MotionSample["pose"]; movement?: never }
  | { movement: Movement; progress: number; separation: number; cut?: number; pose?: never }
);

export async function loadAthlete(withAtlas = false) {
  const [gltf, atlas] = await Promise.all([
    new GLTFLoader().loadAsync(athleteUrl),
    withAtlas ? loadAtlas() : null
  ]);
  const source = gltf.scene.getObjectByName("Athlete") as T.SkinnedMesh;
  const joints = source.skeleton.bones.map((b) => b.name as Joint);
  const bind = Object.fromEntries(source.skeleton.bones.map((b) => [b.name, b.position.clone()])) as BindPose;
  const basis = new Map<Joint, T.Quaternion>();
  for (const bone of source.skeleton.bones) {
    if (bone.userData.basis) {
      const matrix = new T.Matrix4().setFromMatrix3(new T.Matrix3().fromArray(bone.userData.basis));
      basis.set(bone.name as Joint, new T.Quaternion().setFromRotationMatrix(matrix));
    }
  }
  return { source, bind, joints, basis, atlas };
}

type Model = Awaited<ReturnType<typeof loadAthlete>>;

function uniformMaterial() {
  const material = new T.MeshStandardMaterial({ color: 0x87949d, metalness: 0.16, roughness: 0.46 });
  const regions = { value: 0 };
  // Pattern in bind space, so the fabric and region guides deform with the skin.
  material.onBeforeCompile = (shader) => {
    shader.uniforms.regions = regions;
    shader.vertexShader =
      "varying vec3 rest;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nrest = position;");
    shader.fragmentShader =
      "varying vec3 rest;\nuniform int regions;\n" +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
      vec3 p = vec3(abs(rest.x), rest.yz);
      float hem = 0.693 + 0.18 * p.x;
      float waist = 1.078 - 0.10 * p.z;
      if (p.y > hem && p.y < waist && p.x < 0.31) {
        diffuseColor.rgb = vec3(0.016,0.022,0.028);
        if (p.y > waist - 0.045 || p.y < hem + 0.029) diffuseColor.rgb *= 0.42;
        if (abs(p.y - hem - 0.024) < 0.004 || (p.x > 0.18 && abs(p.z - 0.026) < 0.0035))
          diffuseColor.rgb = vec3(0.49,0.92,0.08);
      }
      if (p.x > 0.35) {
        float cuff = distance(p,vec3(0.51,1.115,0.223));
        if (cuff > 0.039 && cuff < 0.089 && p.y > 1.12 && p.z < 0.235) {
          diffuseColor.rgb = cuff < 0.044 ? vec3(0.49,0.92,0.08) : vec3(0.018,0.023,0.025);
        }
      }
      // Soft anatomical landmarks in the model's rest pose. These are
      // static teaching regions, never driven by confidence or effort.
      float primary = 0.0;
      float secondary = 0.0;
      if (regions == 1 && p.x < 0.28) {
        vec3 glute = (p - vec3(0.111,0.932,-0.066))/vec3(0.12,0.141,0.096);
        vec3 ham = (p - vec3(0.131,0.746,-0.042))/vec3(0.098,0.211,0.077);
        vec3 quad = (p - vec3(0.14,0.739,0.093))/vec3(0.11,0.205,0.091);
        primary = 1.0-smoothstep(0.79,1.1,min(length(glute),length(ham)));
        secondary = 1.0-smoothstep(0.78,1.1,length(quad));
      } else if (regions == 2) {
        vec3 core = (p - vec3(0.06,1.18,0.092))/vec3(0.115,0.167,0.107);
        vec3 back = (p - vec3(0.04,1.23,-0.065))/vec3(0.082,0.235,0.064);
        primary = 1.0-smoothstep(0.78,1.08,length(core));
        secondary = 1.0-smoothstep(0.78,1.09,length(back));
      } else if (regions == 3) {
        vec3 deltoid = (p - vec3(0.226,1.436,0.022))/vec3(0.076,0.086,0.096);
        vec3 lat = (p - vec3(0.113,1.323,-0.055))/vec3(0.092,0.159,0.065);
        primary = 1.0-smoothstep(0.75,1.14,length(deltoid));
        secondary = 1.0-smoothstep(0.78,1.1,length(lat));
      }
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(0.48,0.89,0.07),primary*0.92);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(0.09,0.45,0.92),secondary*0.92);
      `
      );
  };
  return { material, regions };
}

export function kettlebell() {
  const bell = new T.Group();
  const iron = new T.MeshStandardMaterial({ color: 0x30363b, roughness: 0.43, metalness: 0.36 });
  const alloy = new T.MeshStandardMaterial({ color: 0x656e76, roughness: 0.32, metalness: 0.5 });
  const stripe = new T.MeshStandardMaterial({ color: lime, roughness: 0.52, emissive: 0x1f3001 });
  // A subtly mottled powder coat. Keep the grain in the bell's own space.
  iron.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "varying vec3 ironPoint;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n ironPoint = position;"
      );
    shader.fragmentShader =
      "varying vec3 ironPoint;\n" +
      shader.fragmentShader.replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        float powder = fract(sin(dot(floor(ironPoint*900.0),vec3(31.07,72.6,19.45)))*4242.59);
        roughnessFactor += .085 * (powder - .5);
        diffuseColor.rgb *= .83 + .34*powder;`
      );
  };
  const weight = new T.Mesh(new T.SphereGeometry(0.115, 96, 64), iron);
  weight.position.y = -0.203;
  weight.scale.y = 0.94;
  const path = new T.CatmullRomCurve3(
    [
      [-0.067, -0.13],
      [-0.115, -0.055],
      [-0.112, -0.013],
      [-0.083, 0],
      [0, 0],
      [0.083, 0],
      [0.112, -0.013],
      [0.115, -0.055],
      [0.067, -0.13]
    ].map(([x, y]) => new T.Vector3(x, y, 0))
  );
  bell.add(weight, new T.Mesh(new T.TubeGeometry(path, 56, 0.017, 16), alloy));
  for (const sign of [-1, 1]) {
    const band = new T.CatmullRomCurve3(
      [0.12, 0.155, 0.19].map((t) => path.getPointAt(sign < 0 ? t : 1 - t))
    );
    const collar = new T.Mesh(new T.TubeGeometry(band, 12, 0.0185, 32), stripe);
    const badge = new T.Mesh(new T.CylinderGeometry(0.054, 0.054, 0.011, 40), iron);
    badge.position.set(0, -0.203, sign * 0.105);
    badge.rotation.x = Math.PI / 2;
    const ring = new T.Mesh(new T.TorusGeometry(0.045, 0.003, 8, 40), stripe);
    ring.position.set(0, -0.203, 0.111 * sign);
    bell.add(collar, badge, ring);
  }
  return bell;
}

function atlasFocus(layers: AnatomyLayerState, region?: SceneFrame["region"]) {
  return !layers.muscles ? 0 : region === "Core" ? 3 : region === "Shoulders" ? 5 : 1;
}

function athlete(model: Model, ghost = false) {
  const { source, bind, joints, basis } = model;
  const group = new T.Group();
  const { material, regions } = uniformMaterial();
  const anatomy = model.atlas ? createAtlas(model.atlas, ghost) : null;
  if (anatomy) group.add(anatomy.group);
  const skin = new T.SkinnedMesh(
    source.geometry,
    ghost
      ? new T.MeshBasicMaterial({
          color: ice,
          transparent: true,
          opacity: 0.24,
          depthWrite: false,
          side: T.BackSide
        })
      : material
  );
  if (ghost) {
    // Highlight the other rep's silhouette without obscuring its joints.
    skin.material.onBeforeCompile = (shader) => {
      shader.vertexShader =
        "varying float rim;\n" +
        shader.vertexShader.replace(
          "#include <defaultnormal_vertex>",
          "#include <defaultnormal_vertex>\n rim=abs(normalize(transformedNormal).z);"
        );
      shader.fragmentShader =
        "varying float rim;\n" +
        shader.fragmentShader.replace(
          "#include <opaque_fragment>",
          "diffuseColor.a = mix(0.75,0.2,smoothstep(0.03,0.42,rim));\n#include <opaque_fragment>"
        );
    };
  }
  const bones = joints.map((name) => {
    const bone = new T.Bone();
    bone.position.copy(bind[name]);
    return bone;
  });
  group.add(skin, ...bones);
  group.updateMatrixWorld();
  skin.bind(new T.Skeleton(bones));
  skin.frustumCulled = false;
  skin.castShadow = skin.receiveShadow = !ghost;
  const bell = ghost ? null : kettlebell();
  if (bell) group.add(bell);
  const line = new T.LineSegments(
    new T.BufferGeometry(),
    new T.LineBasicMaterial({
      color: ghost ? ice : lime,
      depthTest: false,
      transparent: true,
      opacity: 0.88
    })
  );
  const links: Joint[][] = [
    ["shoulderL", "shoulderR"],
    ["hipL", "hipR"],
    ["ankleL", "kneeL", "hipL", "shoulderL", "elbowL", "wristL"],
    ["ankleR", "kneeR", "hipR", "shoulderR", "elbowR", "wristR"]
  ];
  const segments = links.flatMap((chain) => chain.flatMap((name, i) => (i ? [chain[i - 1], name] : [])));
  line.geometry.setAttribute("position", new T.BufferAttribute(new Float32Array(segments.length * 3), 3));
  line.frustumCulled = false;
  line.renderOrder = 3;
  group.add(line);
  const dotShape = new T.SphereGeometry(0.017, 12, 8);
  const dotMaterial = new T.MeshBasicMaterial({
    color: ghost ? ice : lime,
    depthTest: false,
    transparent: true
  });
  const markers = Array.from(new Set(segments), (name) => {
    const dot = new T.Mesh(dotShape, dotMaterial);
    dot.renderOrder = 4;
    group.add(dot);
    return { dot, name };
  });
  function update(
    rig: Rig,
    layers: AnatomyLayerState,
    example: boolean,
    region?: SceneFrame["region"],
    mode?: SceneFrame["mode"],
    trackMuscle = false
  ) {
    const anatomical = anatomy && mode && mode !== "athlete";
    skin.visible = !anatomical && (ghost || layers.body || layers.muscles);
    if (anatomy) {
      anatomy.group.visible = !!anatomical;
      if (anatomical) anatomy.update(rig, mode === "muscles", atlasFocus(layers, region), trackMuscle);
    }
    regions.value = !layers.muscles ? 0 : region === "Core" ? 2 : region === "Shoulders" ? 3 : 1;
    if (skin.visible)
      bones.forEach((bone, index) => {
        const name = joints[index];
        bone.position.copy(rig[name].position);
        bone.quaternion.copy(rig[name].rotation);
        const neutral = basis.get(name);
        if (neutral) bone.quaternion.multiply(neutral);
      });
    if (bell) {
      bell.visible = example;
      bell.position.copy(rig.handle.position);
      bell.quaternion.copy(rig.handle.rotation);
    }
    const show = layers.skeleton || (!skin.visible && !anatomical);
    line.visible = show;
    for (const { dot } of markers) dot.visible = show;
    if (!show) return;
    const points = line.geometry.getAttribute("position");
    segments.forEach((name, i) => {
      const { x, y, z } = rig[name].position;
      points.setXYZ(i, x, y, z);
    });
    points.needsUpdate = true;
    for (const { dot, name } of markers) {
      dot.position.copy(rig[name].position);
    }
  }
  return { group, update, anatomy, bell };
}

function studio(scene: T.Scene) {
  scene.add(new T.HemisphereLight(0xe7f5ff, 0x95817b, 1.02));
  const key = new T.DirectionalLight(0xfff4e3, 3.25);
  key.position.set(-1.65, 3.4, 3.2);
  key.castShadow = true;
  // The light is fixed. Reuse its depth map across orbits and 4K export tiles.
  key.shadow.autoUpdate = false;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { top: 2.1, bottom: -1.45, left: -1.63, right: 1.63, near: 1, far: 10 });
  key.shadow.radius = 3;
  key.shadow.normalBias = 0.003;
  key.shadow.bias = -0.0003;
  const rim = new T.DirectionalLight(0xb4d8ff, 4.1);
  rim.position.set(1, 1.4, -3);
  const edge = new T.DirectionalLight(0xffe5d6, 1.45);
  edge.position.set(3, 1, 1);
  scene.add(key, rim, edge);
  const ground = new T.Mesh(new T.PlaneGeometry(10, 10), new T.ShadowMaterial({ opacity: 0.3 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  const ticks: T.Vector3[] = [];
  function point(angle: number, radius: number) {
    return new T.Vector3(Math.sin(angle) * radius, 0.002, Math.cos(angle) * radius);
  }
  for (let i = 0; i < 144; i++) {
    const theta = (i * Math.PI) / 72;
    ticks.push(point(theta, 1), point(theta, i % 12 === 0 ? 1.08 : 1.024));
    for (const radius of [0.55, 0.975]) ticks.push(point(theta, radius), point(theta + Math.PI / 72, radius));
  }
  const marks = new T.LineSegments(
    new T.BufferGeometry().setFromPoints(ticks),
    new T.LineBasicMaterial({ color: 0xc7dedc, transparent: true, opacity: 0.23 })
  );
  scene.add(marks);
  const shadow = new T.Mesh(
    new T.PlaneGeometry(2.1, 1.44),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `varying vec2 vUv; void main(){vUv = uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
      fragmentShader: `varying vec2 vUv; void main(){
      vec2 p = vUv - 0.5;
      vec2 d = vec2(abs(p.x)-0.13,p.y);
      float contact=exp(-dot(d*d,vec2(420.0,100.0)));
      gl_FragColor=vec4(0.0,0.0,0.0,0.52*exp(-dot(p,p)*22.0)+0.47*contact);
    }`
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, 0.001, 0.07);
  scene.add(shadow);
  return key;
}

function sampleLesson(bind: BindPose, movement: Movement, focus?: JointFocus) {
  const angles: number[] = [];
  const path: T.Vector3[] = [];
  for (let i = 0; i <= 100; i++) {
    const progress = i / 100;
    const rig = movementRig(bind, movement.id, progress);
    angles.push(jointSample(movement, rig, progress, focus).angle);
    path.push(movement.id === "march" ? rig.kneeR.position : rig.handle.position);
  }
  return { angles, path };
}

export function createStage(canvas: HTMLCanvasElement, model: Model, live: boolean) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  // On software WebGL, a second pass over the full atlas for each shadow
  // map can block playback. Keep baked occlusion, contact shadows and every
  // selectable part. High-resolution exports still use the full light rig.
  const gl = renderer.getContext();
  const details = gl.getExtension("WEBGL_debug_renderer_info");
  const software =
    details &&
    /swiftshader|llvmpipe|softpipe|software rasterizer|microsoft basic render driver/i.test(
      gl.getParameter(details.UNMASKED_RENDERER_WEBGL)
    );
  const shadows = !live && !software;
  renderer.shadowMap.enabled = shadows;
  renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene();
  const key = studio(scene);
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 20);
  const body = athlete(model);
  const ghost = athlete(model, true);
  const trace = new T.Line(
    new T.BufferGeometry(),
    new T.LineDashedMaterial({
      color: lime,
      dashSize: 0.013,
      gapSize: 0.018,
      transparent: true,
      opacity: 0.9
    })
  );
  scene.add(body.group, ghost.group, trace);
  let current: SceneFrame | null = null;
  let mode: SceneFrame["mode"];
  let rep: Rep | undefined;
  const lessons = new Map<BindPose, Map<string, ReturnType<typeof sampleLesson>>>();
  function lessonSeries(bind: BindPose, movement: Movement, focus?: JointFocus) {
    let entries = lessons.get(bind);
    if (!entries) {
      entries = new Map();
      lessons.set(bind, entries);
    }
    const id = focus ? [movement.id, focus.region, focus.side].join("/") : movement.id;
    let entry = entries.get(id);
    if (!entry) {
      entry = sampleLesson(bind, movement, focus);
      entries.set(id, entry);
    }
    return entry;
  }
  function currentBind() {
    return mode && mode !== "athlete" && model.atlas ? model.atlas.bind : model.bind;
  }
  let movementPath: Movement | undefined;
  let demoRig: Rig | undefined;
  let pathMode: SceneFrame["mode"];
  let liveTrail: T.Vector3[] = [];
  let latest: MotionSample["pose"] | undefined;
  let attempt: number | null | undefined;
  // Merge initial sizing, pose and pointer changes into one render.
  let request = 0;
  let playing = false;
  let disposed = false;
  let interactionTimer = 0;
  let lastGesture = -Infinity;
  const motionController = new AbortController();
  let motion: ReturnType<typeof motionView> | undefined;
  const slow = slowPlayback();
  let requestedMotion = false;
  function prepareMotion() {
    if (requestedMotion || !model.atlas) return;
    requestedMotion = true;
    const atlas = model.atlas;
    loadMotion(atlas, motionController.signal)
      .then((indices) => {
        if (!disposed) motion = motionView(atlas, indices, [body.group, ghost.group]);
      })
      .catch(() => {
        // Playback can use the full model without the optional index stream.
      });
  }
  if (software) prepareMotion();
  const target = new T.Vector3(0, 0.875, 0.16);
  const pan = new T.Vector3();
  let range = 1;
  let reference: Rig | undefined;
  let staleTarget = true;
  let stalePose = true;
  function updateMatrices() {
    if (!stalePose) return;
    body.group.updateMatrixWorld(true);
    stalePose = false;
  }

  // The camera follows unseparated anatomy independently of what is
  // currently visible. A layer change must never become a framing command.
  function anchor() {
    if (!current?.movement) return body.anatomy?.anchor();
    const focus = current.follow;
    if (!focus || !body.anatomy || !reference) return;
    if (typeof focus !== "string" && focus.joint) {
      const { region, side } = focus.joint;
      const center = reference[`${region}${side}`].position.clone();
      if (region === "hip") center.lerp(reference[`knee${side}`].position, 0.3);
      if (region === "shoulder") center.lerp(reference[`elbow${side}`].position, 0.17);
      return center;
    }
    updateMatrices();
    const landmark = body.anatomy.cameraLandmark;
    if (typeof focus === "string") return landmark(focus);
    const a = landmark(focus.structures[0].name);
    const b = landmark(focus.structures[1].name);
    return a && b ? a.lerp(b, 0.5) : (a ?? b);
  }
  function retarget() {
    if (!staleTarget) return;
    staleTarget = false;
    const next = new T.Vector3(0, current?.movement || (mode && mode !== "athlete") ? 0.85 : 0.89, 0.16);
    if (current?.movement) {
      const id = current.movement.id;
      if (id === "push" || id === "press") next.y += 0.15;
      next.z = id === "swing" ? 0.16 : id === "split" ? -0.12 : 0.06;
    }
    const point = current?.movement || range > 1 ? anchor() : undefined;
    if (point) next.lerp(point, current?.movement ? 1 : T.MathUtils.smoothstep(range, 1, 1.5));
    if (current?.movement) next.add(pan);
    camera.position.sub(target).add(next);
    target.copy(next);
    camera.updateMatrixWorld();
  }
  const section = new T.Plane();
  let slices: ReturnType<typeof createSectionScene> | undefined;
  function alignSection() {
    if (!current?.movement || current.cut === undefined) return;
    // The divider is a fraction of the orthographic view. Hold that plane
    // fixed in world space when the exporter changes the camera framing.
    const right = new T.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    const at = target
      .clone()
      .addScaledVector(right, T.MathUtils.lerp(camera.left, camera.right, current.cut));
    section.setFromNormalAndCoplanarPoint(right, at);
  }
  function gesture() {
    if (live || playing) return;
    const now = performance.now();
    if (canvas.matches(":active") || now - lastGesture < 150) {
      clearTimeout(interactionTimer);
      interactionTimer = window.setTimeout(() => {
        interactionTimer = 0;
        render();
      }, 180);
    }
    lastGesture = now;
  }
  const paint = () => renderer.render(scene, camera);
  function present() {
    if (disposed) return;
    // Playback already runs on the display clock. Draw its new pose and
    // HTML annotations together, avoiding a second frame of input latency.
    if (request) cancelAnimationFrame(request);
    request = 0;
    retarget();
    alignSection();
    // The compact map takes the full stage. Keep the pose and camera
    // ready for export but skip WebGL until the model is visible again.
    if (current?.slice && !canvas.clientWidth) return;
    const moving = playing || !!interactionTimer;
    const wholeAtlas =
      !!current &&
      mode !== "athlete" &&
      !current.selection?.isolated &&
      !current.study?.pairOnly &&
      !current.study?.local;
    if (!requestedMotion && slow(performance.now(), playing && !!current?.movement && wholeAtlas))
      prepareMotion();
    const reduced = moving && wholeAtlas ? motion : undefined;
    renderer.shadowMap.enabled = shadows && !moving;
    resize(canvas.clientWidth, canvas.clientHeight, moving);
    if (reduced && current)
      reduced.draw(
        paint,
        atlasFocus(current.layers, current.region),
        !!current.study || !!current.selection || !!current.slice?.selected
      );
    else paint();
    const quality = reduced ? "motion" : "full";
    if (canvas.dataset.quality !== quality) canvas.dataset.quality = quality;
  }
  function render() {
    if (request || disposed) return;
    request = requestAnimationFrame(() => {
      request = 0;
      present();
    });
  }
  const wrist = (rig: Rig) => rig.wristR.position.clone().lerp(rig.wristL.position, 0.5);

  function update(frame: SceneFrame | null) {
    // Preserve the renderer and viewpoint across reacquisition. Clear the
    // previous subject and the trail immediately on loss of evidence.
    const previous = current;
    current = frame;
    stalePose = staleTarget = true;
    body.group.visible = !!frame;
    if (!frame) {
      slices?.hide();
      liveTrail = [];
      attempt = undefined;
      latest = undefined;
      rep = undefined;
      movementPath = undefined;
      demoRig = undefined;
      ghost.group.visible = trace.visible = false;
      trace.geometry.dispose();
      trace.geometry = new T.BufferGeometry();
      render();
      return;
    }
    if (playing !== !!frame.playing) {
      playing = !!frame.playing;
      clearTimeout(interactionTimer);
      interactionTimer = 0;
      lastGesture = -Infinity;
    } else if (
      frame.movement &&
      previous?.movement === frame.movement &&
      (previous.progress !== frame.progress ||
        previous.cut !== frame.cut ||
        previous.slice !== frame.slice ||
        previous.separation !== frame.separation)
    ) {
      gesture();
    }
    key.shadow.needsUpdate = true;
    const forward = frame.movement ? 1 : facing(frame.rep?.samples[0].pose ?? frame.pose);
    if (mode !== frame.mode) {
      mode = frame.mode;
      rep = undefined;
      body.anatomy?.clear();
    }
    const bind = currentBind();
    const rig = frame.movement
      ? movementRig(bind, frame.movement.id, frame.progress)
      : solveRig(bind, frame.pose, forward);
    demoRig = frame.movement ? rig : undefined;
    const track = !!frame.follow && (typeof frame.follow === "string" || !frame.follow.joint);
    reference = demoRig;
    if (mode === "athlete" && frame.movement && frame.follow && model.atlas) {
      reference = movementRig(model.atlas.bind, frame.movement.id, frame.progress);
      if (track) body.anatomy?.update(reference, false, 0, true);
    }
    body.anatomy?.separate(frame.movement ? frame.separation : 0, frame.area);
    const slice = frame.slice;
    const clipped = !!slice && slice.cut !== "none";
    renderer.localClippingEnabled = clipped || (!!frame.movement && frame.cut !== undefined);
    if (!slice) {
      slices?.hide();
      body.anatomy?.reveal(renderer.localClippingEnabled ? section : null);
    }
    body.update(rig, frame.layers, !!frame.example, frame.region, mode, track);
    body.anatomy?.select(frame.selection, frame.study, slice?.site === "knee" ? slice.side : undefined);
    if (slice && body.anatomy && model.atlas) {
      updateMatrices();
      body.anatomy.highlight(slice.selected);
      slices ??= createSectionScene(scene, model.atlas, body.anatomy);
      slices.update(rig, slice);
    }
    if (body.bell && (clipped || frame.selection?.isolated || frame.study?.pairOnly || frame.study?.local))
      body.bell.visible = false;
    ghost.group.visible = !!frame.compare;
    if (frame.compare) ghost.update(solveRig(bind, frame.compare.pose), frame.layers, false, undefined, mode);
    ghost.anatomy?.select(frame.selection);
    trace.visible = frame.layers.trail && !frame.study?.local;
    let points: T.Vector3[] | undefined;
    if (frame.movement) {
      if (trace.visible && (movementPath !== frame.movement || pathMode !== mode)) {
        movementPath = frame.movement;
        pathMode = mode;
        points = lessonSeries(bind, frame.movement).path;
      }
    } else if (frame.rep && frame.rep !== rep) {
      rep = frame.rep;
      points = rep.samples.map((s) => wrist(solveRig(bind, s.pose, forward)));
    } else if (!frame.rep && latest !== frame.pose) {
      latest = frame.pose;
      if (frame.attempt !== attempt) liveTrail = [];
      attempt = frame.attempt;
      liveTrail = [...liveTrail.slice(-50), wrist(rig)];
      if (trace.visible) points = liveTrail;
    }
    if (points) {
      trace.geometry.dispose();
      trace.geometry = new T.BufferGeometry().setFromPoints(points);
      trace.computeLineDistances();
    }
    render();
  }

  function resize(width: number, height: number, moving: boolean) {
    if (!width || !height) return;
    // Supersample still poses. The live path leaves headroom for inference.
    const density = live
      ? Math.min(1.25, window.devicePixelRatio)
      : moving
        ? Math.min(software ? 0.82 : 1.25, Math.sqrt((software ? 420000 : 1500000) / (width * height)))
        : software
          ? 1
          : Math.min(
              3840 / width,
              2160 / height,
              document.fullscreenElement ? 4 : Math.max(2, window.devicePixelRatio)
            );
    const size = renderer.getSize(new T.Vector2());
    if (size.x !== width || size.y !== height || renderer.getPixelRatio() !== density)
      renderer.setDrawingBufferSize(width, height, density);
  }

  let lastAzimuth: number | undefined, lastElevation: number | undefined;
  let lastPanX = 0,
    lastPanY = 0;
  function view(azimuth: number, elevation: number, zoom: number, panX = 0, panY = 0) {
    const bounds = current?.slice && !canvas.clientWidth ? (canvas.parentElement ?? canvas) : canvas;
    const width = bounds.clientWidth,
      height = bounds.clientHeight;
    if (!width || !height) return;
    const aspect = width / height;
    if (
      lastAzimuth !== undefined &&
      (lastAzimuth !== azimuth ||
        lastElevation !== elevation ||
        range !== zoom ||
        lastPanX !== panX ||
        lastPanY !== panY)
    )
      gesture();
    lastAzimuth = azimuth;
    lastElevation = elevation;
    lastPanX = panX;
    lastPanY = panY;
    range = zoom;
    const overhead = current?.movement && ["press", "push"].includes(current.movement.id);
    const framing = current?.movement
      ? studyFraming(!!overhead, width, height)
      : { x: 0.5, y: 0.5, span: Math.max(live ? 2.13 : 2.08, 2.02 / aspect) };
    const span = framing.span / zoom;
    camera.top = span * framing.y;
    camera.bottom = camera.top - span;
    camera.left = -span * aspect * framing.x;
    camera.right = camera.left + span * aspect;
    camera.position.setFromSphericalCoords(5, Math.PI / 2 - elevation, azimuth).add(target);
    camera.lookAt(target);
    pan.set(panX, panY, 0).applyQuaternion(camera.quaternion);
    staleTarget = true;
    camera.updateProjectionMatrix();
    render();
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    motionController.abort();
    body.anatomy?.clear();
    motion?.dispose();
    slices?.dispose();
    body.anatomy?.dispose();
    clearTimeout(interactionTimer);
    cancelAnimationFrame(request);
    scene.traverse((node) => {
      if (node instanceof T.SkinnedMesh) node.skeleton.dispose();
      if (node instanceof T.Mesh || node instanceof T.Line) {
        node.geometry.dispose();
        node.material.dispose();
      }
    });
    key.shadow.dispose();
    renderer.dispose();
  }
  function identify(clientX: number, clientY: number) {
    if (!body.anatomy?.group.visible) return "";
    const rect = canvas.getBoundingClientRect();
    const pointer = new T.Vector2(
      (2 * (clientX - rect.left)) / rect.width - 1,
      1 - (2 * (clientY - rect.top)) / rect.height
    );
    const ray = new T.Raycaster();
    ray.setFromCamera(pointer, camera);
    const label = body.anatomy.identify(ray, body.bell);
    render();
    return label;
  }
  function clearSelection() {
    body.anatomy?.clear();
    render();
  }
  return {
    view,
    present,
    update,
    dispose,
    identify,
    clearSelection,
    zoomFor: (name: string) => body.anatomy?.zoomFor(name) ?? 2.45,
    jointSeries() {
      return current?.movement
        ? lessonSeries(currentBind(), current.movement, current.study?.joint).angles
        : undefined;
    },
    jointGuide() {
      if (!demoRig || !current?.movement) return;
      const sample = jointSample(current.movement, demoRig, current.progress, current.study?.joint);
      retarget();
      camera.updateMatrixWorld();
      const points = sample.points.map((point) => {
        const { x, y } = point.clone().project(camera);
        return [((1 + x) * canvas.clientWidth) / 2, ((1 - y) * canvas.clientHeight) / 2];
      });
      return { ...sample, points };
    },
    project(name: string, source = false) {
      retarget();
      updateMatrices();
      const point = body.anatomy?.landmark(name)?.project(camera);
      const native = source && body.anatomy?.cameraLandmark(name)?.project(camera);
      return (
        point && {
          x: (point.x + 1) * 50,
          y: (1 - point.y) * 50,
          origin: native ? { x: (native.x + 1) * 50, y: (1 - native.y) * 50 } : undefined
        }
      );
    },
    sectionFrame: () => slices?.get(),
    exportPng() {
      const previous = renderer.shadowMap.enabled;
      renderer.shadowMap.enabled = true;
      key.shadow.needsUpdate = true;
      try {
        // Rendering and canvas restoration are synchronous. Only PNG encoding
        // continues after control returns to the browser.
        retarget();
        alignSection();
        const caption = current?.movement
          ? {
              lesson: current.movement.title,
              step: stepAt(current.movement, current.progress),
              elapsed: current.movement.seconds * 1000 * current.progress,
              example: true,
              selection: current.selection,
              study: current.study,
              closeUp: range > 1.01 || pan.lengthSq() > 0,
              separated: current.separation > 0,
              separationLabel:
                "EXPLODE  ·  " +
                regions[current.area ?? "all"].toUpperCase() +
                "  ·  " +
                Math.round(current.separation * 100) +
                "%",
              cut: current.cut !== undefined
            }
          : current?.sample && current.rep
            ? {
                sample: current.sample,
                elapsed: current.sample.time - current.rep.samples[0].time,
                example: !!current.example,
                selection: current.selection,
                closeUp: range > 1.01 && !!current.selection
              }
            : undefined;
        return renderPosePng(
          renderer,
          scene,
          camera,
          [body.group, ghost.group, trace],
          caption,
          current?.movement && current.slice ? slices?.sheet(current.movement, current.progress) : undefined
        );
      } finally {
        renderer.shadowMap.enabled = previous;
      }
    }
  };
}
