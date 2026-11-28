import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

import { mountCabin } from "./cabin-model";
import { nsx, type VehicleViewConfig } from "./vehicle-config";
import type { CockpitFrame, Lighting, RenderQuality, ViewOptions } from "./vehicle-view";

import { roadLoop as loop, roadPhase } from "./road-position";

const roadJoints = [31, 105];

function mesh(geometry: T.BufferGeometry, color: number) {
  return new T.Mesh(geometry, new T.MeshLambertMaterial({ color }));
}

function box(width: number, height: number, depth: number, color: number, x: number, y: number, z: number) {
  const object = mesh(new T.BoxGeometry(width, height, depth), color);
  object.position.set(x, y, z);
  return object;
}

function repeatBoxes(width: number, height: number, depth: number, color: number, offset: (i: number) => [number, number, number]) {
  const count = Math.floor((loop - 4) / 10) + 1;
  const batch = new T.InstancedMesh(new T.BoxGeometry(width, height, depth), new T.MeshLambertMaterial({ color }), count);
  const matrix = new T.Matrix4();
  for (let i = 0; i < count; i++) batch.setMatrixAt(i, matrix.makeTranslation(...offset(i)));
  return batch;
}

function track() {
  const segment = new T.Group();
  segment.add(box(65, 0.18, loop, 0x594453, 0, -0.13, -loop / 2));
  segment.add(box(8.2, 0.08, loop, 0x393542, 0, -0.03, -loop / 2));
  for (const joint of roadJoints) segment.add(box(7.9, .002, .055, 0x302c34, 0, .012, -joint));
  for (const side of [-1, 1]) {
    segment.add(box(0.11, 0.017, loop, 0xe1c1a0, side * 3.86, 0.017, -loop / 2));
    segment.add(box(0.12, 0.017, loop, 0xe6a458, side * 0.10, 0.018, -loop / 2));
    segment.add(box(0.13, 0.23, loop, 0x9b8793, side * 5.3, 0.62, -loop / 2));
    segment.add(
      repeatBoxes(0.13, 0.73, 0.13, 0x736571, i => [side * 5.3, .36, -3 - i * 10]),
      repeatBoxes(0.17, 0.12, 0.10, 0xffb96e, i => [side * 5.2, .63, -2.98 - i * 10]),
      repeatBoxes(0.09, 0.02, 0.34, 0xffd687, i => [side * .10, .035, -3 - i * 10]),
    );
  }
  const trees = new T.InstancedMesh(new T.ConeGeometry(1, 3, 5),
    new T.MeshLambertMaterial({ color: 0xffffff }), 116);
  const trunk = new T.InstancedMesh(new T.CylinderGeometry(.12, .17, 1.1, 4),
    new T.MeshLambertMaterial({ color: 0x382b37 }), 58);
  const transform = new T.Object3D();
  const tones = [0x2a3639, 0x393c47, 0x46414f];
  for (let i = 0; i < 58; i++) {
    const x = (i % 2 ? -1 : 1) * (7.1 + (i * 23 % 140) / 10);
    const z = -1 - (i * 37 % (loop - 2));
    const size = 0.85 + (i * 17 % 21) / 15;
    transform.position.set(x, .55, z);
    transform.rotation.y = i;
    transform.scale.setScalar(size);
    transform.updateMatrix();
    trunk.setMatrixAt(i, transform.matrix);
    for (let j = 0; j < 2; j++) {
      transform.position.y = (1.9 + j * 1.3) * size;
      transform.scale.setScalar(size * (1 - j * .24));
      transform.updateMatrix();
      trees.setMatrixAt(i * 2 + j, transform.matrix);
      trees.setColorAt(i * 2 + j, new T.Color(tones[(i + j) % tones.length]));
    }
  }
  segment.add(trees, trunk);
  return segment;
}

function backdrop() {
  const mountains = new T.InstancedMesh(new T.ConeGeometry(1, 1, 7), new T.MeshLambertMaterial(), 45);
  const transform = new T.Object3D();
  for (let layer = 0; layer < 3; layer++) {
    const color = [0x966383, 0x695471, 0x504761][layer];
    for (let i = 0; i < 15; i++) {
      const x = (i - 7) * (34 - 5 * layer);
      const height = 29 + (i * 19 + layer * 23) % 43;
      const radius = 35 + i % 3 * 8;
      transform.position.set(x, height * .15 - 17, -215 + layer * 27 - (i * 13 % 15));
      transform.scale.set(radius, height, radius);
      transform.rotation.y = i * .87;
      transform.updateMatrix();
      mountains.setMatrixAt(15 * layer + i, transform.matrix);
      mountains.setColorAt(15 * layer + i, new T.Color(color));
    }
  }
  return mountains;
}

const qualitySettings = {
  low: { ratio: .8, mirrorWidth: 96, mirrorInterval: 420, frameInterval: 32 },
  standard: { ratio: 1.5, mirrorWidth: 192, mirrorInterval: 150, frameInterval: 24 },
  high: { ratio: 2, mirrorWidth: 320, mirrorInterval: 65, frameInterval: 0 },
} satisfies Record<RenderQuality, { ratio: number; mirrorWidth: number; mirrorInterval: number; frameInterval: number }>;

const lightingSettings = {
  day: { sky: 0x83aed3, horizon: 0xe1eced, sun: 0xffead3, fill: 2.25, direct: 2.9, ambient: .30 },
  sunset: { sky: 0x69617f, horizon: 0xe3aa8d, sun: 0xffc198, fill: 1.95, direct: 2.25, ambient: .24 },
  night: { sky: 0x0e1527, horizon: 0x434664, sun: 0xc9d3f6, fill: 1.0, direct: .48, ambient: .13 },
} satisfies Record<Lighting, { sky: number; horizon: number; sun: number; fill: number; direct: number; ambient: number }>;

function makeSky() {
  const material = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: { upper: { value: new T.Color() }, horizon: { value: new T.Color() } },
    vertexShader: `varying vec3 direction;
      void main() {
        direction = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `varying vec3 direction;
      uniform vec3 upper;
      uniform vec3 horizon;
      void main() {
        float altitude = smoothstep(-.035, .53, normalize(direction).y);
        gl_FragColor = vec4(mix(horizon, upper, altitude), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return new T.Mesh(new T.SphereGeometry(260, 24, 12), material);
}

export function createCockpit(
  canvas: HTMLCanvasElement,
  available: (enabled: boolean) => void,
  progress: (amount: number | null, failed?: boolean) => void,
  readOptions: () => ViewOptions,
  vehicleConfig: VehicleViewConfig = nsx,
) {
  let renderer: T.WebGLRenderer;
  try {
    renderer = new T.WebGLRenderer({ canvas, alpha: false, antialias: true, powerPreference: "default" });
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
  } catch {
    progress(null, true);
    available(false);
    return null;
  }
  const scene = new T.Scene();
  const fog = new T.Fog(0xb87988, 46, 238);
  scene.fog = fog;
  const sky = makeSky();
  const skyColors = sky.material.uniforms;
  const camera = new T.PerspectiveCamera(49, 1, .022, 300);
  const fill = new T.HemisphereLight(0xffebe2, 0x8e7b83, 2);
  const sun = new T.DirectionalLight(0xffcd9e, 2.3);
  sun.position.set(-8, 10, -5);
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -7;
  sun.shadow.camera.right = sun.shadow.camera.top = 7;
  sun.shadow.normalBias = .025;
  function createEnvironment() {
    const room = new RoomEnvironment();
    const pmrem = new T.PMREMGenerator(renderer);
    const environment = pmrem.fromScene(room, .08, .1, 100, { size: 64 });
    scene.environment = environment.texture;
    room.dispose();
    pmrem.dispose();
    return environment;
  }
  let environment = createEnvironment();
  const hills = backdrop();
  const rearHills = hills.clone(true);
  rearHills.rotation.y = Math.PI;
  scene.add(camera, sky, fill, sun, hills, rearHills);

  const road = new T.Group();
  const source = track();
  const chunks = Array.from({ length: 5 }, (_, i) => {
    const segment = i === 0 ? source : source.clone(true);
    road.add(segment);
    return segment;
  });
  for (const segment of chunks) segment.children[1].receiveShadow = true;
  scene.add(road);

  const vehicle = new T.Group();
  scene.add(vehicle);
  let cabin: ReturnType<typeof mountCabin> | undefined;
  let frame: CockpitFrame | undefined;
  let lost = false;
  let lastFrame = -Infinity;
  let lastMirror = -Infinity;
  let nextMirror = 0;
  let refreshMirrors = true;
  let lastStill = "";
  let quality: RenderQuality | undefined;
  let lighting: Lighting | undefined;
  let view: ViewOptions["view"] | undefined;
  let pointer: { id: number; x: number; y: number } | undefined;
  let yaw = 0;
  let pitch = 0;
  const look = new T.Vector3();
  const offset = new T.Vector3();
  const aim = new T.Vector3();
  const mirrorPosition = new T.Vector3();
  const orientation = new T.Spherical();

  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }

  function adjustQuality(next: RenderQuality) {
    quality = next;
    const { ratio, mirrorWidth } = qualitySettings[next];
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, ratio));
    resize();
    cabin?.setLightweight(next === "low");
    for (const mirror of cabin?.mirrors ?? []) {
      mirror.target?.dispose();
      mirror.target = new T.WebGLRenderTarget(mirrorWidth, Math.round(mirrorWidth / mirror.camera.aspect));
      mirror.material.map = mirror.target.texture;
      mirror.material.color.setHex(0xffffff);
      mirror.material.needsUpdate = true;
    }
    lastMirror = -Infinity;
    refreshMirrors = true;
  }

  function adjustLighting(next: Lighting) {
    lighting = next;
    const light = lightingSettings[next];
    skyColors.upper.value.setHex(light.sky);
    skyColors.horizon.value.setHex(light.horizon);
    fog.color.setHex(light.horizon);
    sun.color.setHex(light.sun);
    sun.intensity = light.direct;
    fill.color.setHex(light.sun);
    fill.intensity = light.fill;
    scene.environmentIntensity = light.ambient;
    lastMirror = -Infinity;
    refreshMirrors = true;
  }

  function positionCamera(options: ViewOptions, next: CockpitFrame) {
    const pose = vehicleConfig.cameras[options.view];
    offset.set(...pose.position);
    look.set(...pose.target).sub(offset);
    if (options.view === "driver") {
      const vibration = next.reducedMotion ? 0 : Number(next.running) * .0015 * Math.sin(next.time * .076)
        + next.stallPulse * .012 * Math.sin(next.time * .042);
      offset.y += options.seatHeight + vibration;
      offset.z += options.seatReach;
    }
    orientation.setFromVector3(look);
    orientation.theta += yaw;
    orientation.phi = T.MathUtils.clamp(orientation.phi + pitch, .15, Math.PI - .15);
    aim.setFromSpherical(orientation).add(offset);
    vehicle.localToWorld(offset);
    vehicle.localToWorld(aim);
    camera.position.copy(offset);
    camera.lookAt(aim);
    camera.fov = options.view === "driver" ? options.fieldOfView : pose.fov;
    camera.updateProjectionMatrix();
  }

  function updateMirrors(now: number, interval: number) {
    if (!cabin || now - lastMirror < interval / cabin.mirrors.length) return;
    lastMirror = now;
    const mirrors = refreshMirrors ? cabin.mirrors : [cabin.mirrors[nextMirror]];
    refreshMirrors = false;
    nextMirror = (nextMirror + 1) % cabin.mirrors.length;
    vehicle.visible = false;
    renderer.shadowMap.autoUpdate = false;
    try {
      for (const mirror of mirrors) {
        if (!mirror.target) continue;
        mirror.camera.getWorldPosition(mirrorPosition);
        aim.copy(mirror.direction).transformDirection(vehicle.matrixWorld).add(mirrorPosition);
        mirror.camera.lookAt(aim);
        renderer.setRenderTarget(mirror.target);
        renderer.render(scene, mirror.camera);
      }
    } finally {
      renderer.setRenderTarget(null);
      renderer.shadowMap.autoUpdate = true;
      vehicle.visible = true;
    }
  }

  function render(now: number, force = false) {
    if (lost || !cabin || !frame || !canvas.clientWidth || !canvas.clientHeight) return;
    const options = readOptions();
    const settings = qualitySettings[options.quality];
    if (!force && now - lastFrame < settings.frameInterval) return;
    const isStill = Math.abs(frame.speed) < .001 && !frame.stallPulse;
    const still = isStill ? [frame.distance, frame.grade, frame.suspension, Math.round(frame.rpm / 10), frame.gear, frame.pedals.clutch,
      frame.pedals.brake, frame.pedals.throttle, frame.pedals.handbrake, options.view, options.quality,
      options.lighting, options.seatHeight, options.seatReach, options.fieldOfView, options.steering].join() : "";
    const idleInterval = frame.running && !frame.reducedMotion && options.view === "driver" ? 115 : 500;
    if (!force && still && still === lastStill && now - lastFrame < idleInterval) return;
    lastStill = still;
    const delta = Math.min((now - lastFrame) / 1000, .1);
    lastFrame = now;
    if (quality !== options.quality) adjustQuality(options.quality);
    if (lighting !== options.lighting) adjustLighting(options.lighting);
    if (view !== options.view) {
      view = options.view;
      yaw = pitch = 0;
    }
    const phase = roadPhase(frame.distance);
    chunks.forEach((chunk, i) => { chunk.position.z = phase + (2 - i) * loop; });
    const slope = Math.atan(frame.grade);
    road.rotation.x = slope;
    const front = vehicleConfig.wheels[0][2];
    const rear = vehicleConfig.wheels[2][2];
    function jointLift(axle: number) {
      return Math.max(...roadJoints.map(joint => Math.max(0, 1 - Math.abs(phase - joint - axle) / .29)));
    }
    const bump = frame.reducedMotion ? 0 : Math.min(Math.abs(frame.speed) * .0012, .008);
    const frontLift = jointLift(front) * bump;
    const rearLift = jointLift(rear) * bump;
    vehicle.position.set(-1.85, -frame.suspension * .034 + (frontLift + rearLift) / 2, 0);
    vehicle.rotation.x = slope - frame.suspension * .023 + (frontLift - rearLift) / (rear - front);
    vehicle.updateMatrixWorld();
    cabin.update(frame, options.steering, options.lighting === "night", view, delta);
    positionCamera(options, frame);
    renderer.shadowMap.enabled = options.quality === "high" && (view === "exterior" || view === "engine");
    sun.castShadow = renderer.shadowMap.enabled;
    if (view === "driver" || view === "rear" || view === "exterior") {
      updateMirrors(now, isStill ? 600 : settings.mirrorInterval);
    }
    renderer.render(scene, camera);
  }

  new ResizeObserver(() => {
    resize();
    render(performance.now(), true);
  }).observe(canvas);
  function changeLook(horizontal: number, vertical: number) {
    yaw = T.MathUtils.clamp(yaw + horizontal, -2.85, 2.85);
    pitch = T.MathUtils.clamp(pitch + vertical, -1.1, 1.15);
    lastStill = "";
  }
  canvas.addEventListener("pointerdown", event => {
    if (pointer || event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  canvas.addEventListener("pointermove", event => {
    if (pointer?.id !== event.pointerId) return;
    changeLook((pointer.x - event.clientX) * .007, (pointer.y - event.clientY) * .007);
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  canvas.addEventListener("lostpointercapture", event => {
    if (pointer?.id === event.pointerId) pointer = undefined;
  });
  canvas.addEventListener("keydown", event => {
    if (event.key === "ArrowLeft") changeLook(.12, 0);
    else if (event.key === "ArrowRight") changeLook(-.12, 0);
    else if (event.key === "ArrowUp") changeLook(0, -.12);
    else if (event.key === "ArrowDown") changeLook(0, .12);
    else if (event.key === "Home") {
      yaw = pitch = 0;
      render(performance.now(), true);
    }
    else return;
    event.preventDefault();
  });
  canvas.addEventListener("dblclick", () => {
    yaw = pitch = 0;
    render(performance.now(), true);
  });
  canvas.addEventListener("webglcontextlost", event => {
    event.preventDefault();
    lost = true;
    available(false);
  });
  canvas.addEventListener("webglcontextrestored", () => {
    lost = false;
    quality = undefined;
    environment.dispose();
    environment = createEnvironment();
    if (cabin) {
      available(true);
      render(performance.now(), true);
    }
  });

  new GLTFLoader().load(vehicleConfig.url, gltf => {
    const model = gltf.scene;
    model.traverse(node => {
      if ((node as T.Mesh).isMesh) {
        node.castShadow = !node.name.startsWith("WIS");
        node.receiveShadow = false;
      }
    });
    cabin = mountCabin(vehicle, model, vehicleConfig);
    progress(1);
    if (!lost) available(true);
    render(performance.now(), true);
  }, event => progress(event.lengthComputable && event.total ? event.loaded / event.total : null), () => {
    progress(null, true);
    available(false);
  });

  return (next: CockpitFrame) => {
    frame = next;
    render(performance.now());
  };
}
