import * as T from "three";
import parkedCarUrl from "./assets/parked-car.glb?url";

interface ViewState {
  distance: number;
  grade: number;
}

const loop = 160;
const repeatPosition = (distance: number) => ((distance % loop) + loop) % loop;

function mesh(geometry: T.BufferGeometry, color: number) {
  return new T.Mesh(geometry, new T.MeshLambertMaterial({ color }));
}

function box(width: number, height: number, depth: number, color: number, x: number, y: number, z: number) {
  const object = mesh(new T.BoxGeometry(width, height, depth), color);
  object.position.set(x, y, z);
  return object;
}

function track() {
  const segment = new T.Group();
  segment.add(box(65, 0.18, loop, 0x594453, 0, -0.13, -loop / 2));
  segment.add(box(8.2, 0.08, loop, 0x393542, 0, -0.03, -loop / 2));
  for (const side of [-1, 1]) {
    segment.add(box(0.11, 0.017, loop, 0xe1c1a0, side * 3.86, 0.017, -loop / 2));
    segment.add(box(0.12, 0.017, loop, 0xe6a458, side * 0.10, 0.018, -loop / 2));
    segment.add(box(0.13, 0.23, loop, 0x9b8793, side * 5.3, 0.62, -loop / 2));
    for (let x = 3; x < loop; x += 10) {
      segment.add(box(0.13, 0.73, 0.13, 0x736571, side * 5.3, 0.36, -x));
      segment.add(box(0.17, 0.12, 0.10, 0xffb96e, side * 5.2, 0.63, -x + 0.02));
    }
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
  // A recessed turnout keeps the parked model separated from the driving lane.
  segment.add(box(4, .075, 15, 0x70606b, -6.5, -0.035, -22));
  return segment;
}

function backdrop() {
  const group = new T.Group();
  for (let layer = 0; layer < 3; layer++) {
    const color = [0x966383, 0x695471, 0x504761][layer];
    for (let i = 0; i < 15; i++) {
      const x = (i - 7) * (34 - 5 * layer);
      const height = 29 + (i * 19 + layer * 23) % 43;
      const mountain = mesh(new T.ConeGeometry(35 + i % 3 * 8, height, 5), color);
      mountain.position.set(x, height * 0.20 - 14, -190 + layer * 27 - (i * 13 % 15));
      mountain.rotation.y = i * 0.87;
      group.add(mountain);
    }
  }
  return group;
}

function cabin() {
  const group = new T.Group();
  group.add(box(5.5, .25, .4, 0x251d2a, 0, -.64, -1.17));
  group.add(box(5.5, .025, .15, 0x7f525b, 0, -.51, -1.32));
  const wheel = mesh(new T.TorusGeometry(.32, .037, 10, 38), 0x211a23);
  wheel.position.set(-.41, -.58, -.97);
  group.add(wheel, box(.49, .055, .05, 0x332832, -.41, -.59, -.96),
    box(.07, .19, .06, 0x332832, -.41, -.68, -.96));
  return group;
}

export function createCockpit(root: HTMLElement) {
  const canvas = root.querySelector("canvas")!;
  const message = root.querySelector<HTMLElement>(".cockpit-fallback")!;
  const credit = root.querySelector<HTMLElement>("#car-credit")!;
  let renderer: T.WebGLRenderer;
  try {
    renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
  } catch {
    message.hidden = false;
    return null;
  }
  const scene = new T.Scene();
  scene.fog = new T.Fog(0xb87988, 46, 240);
  const camera = new T.PerspectiveCamera(53, 1, .05, 300);
  camera.add(cabin());
  scene.add(camera);
  scene.add(new T.HemisphereLight(0xffdecd, 0x8c739b, 2.1));
  const sun = new T.DirectionalLight(0xffcd9e, 2.3);
  sun.position.set(-25, 30, -70);
  scene.add(sun, backdrop());
  const road = new T.Group();
  const source = track();
  const chunks = Array.from({ length: 4 }, (_, i) => {
    const segment = i === 0 ? source : source.clone(true);
    road.add(segment);
    return segment;
  });
  scene.add(road);

  let state: ViewState = { distance: 0, grade: 0 };
  let lost = false;
  function render() {
    if (lost || !canvas.clientWidth || !canvas.clientHeight) return;
    const phase = repeatPosition(state.distance);
    chunks.forEach((chunk, i) => { chunk.position.z = phase + (1 - i) * loop; });
    const slope = Math.atan(state.grade);
    road.rotation.x = slope;
    camera.position.set(-1.85, 1.55, 0);
    camera.rotation.x = slope * .74 - .065;
    renderer.render(scene, camera);
  }
  new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (width && height) {
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      render();
    }
  }).observe(canvas);
  canvas.addEventListener("webglcontextlost", event => {
    event.preventDefault();
    lost = true;
    message.hidden = false;
  });
  canvas.addEventListener("webglcontextrestored", () => {
    lost = false;
    message.hidden = true;
    render();
  });

  void import("three/addons/loaders/GLTFLoader.js").then(({ GLTFLoader }) =>
    new GLTFLoader().loadAsync(parkedCarUrl)).then(({ scene: model }) => {
    const bounds = new T.Box3().setFromObject(model);
    const size = bounds.getSize(new T.Vector3());
    const center = bounds.getCenter(new T.Vector3());
    model.position.sub(center);
    model.position.y += size.y / 2;
    const car = new T.Group();
    car.add(model);
    car.scale.setScalar(3.8 / Math.max(size.x, size.y, size.z));
    car.rotation.y = size.x > size.z ? Math.PI / 2 : 0;
    car.position.set(-6.9, 0, -21);
    chunks.forEach(chunk => chunk.add(car.clone(true)));
    credit.hidden = false;
    render();
  }).catch(() => {
    credit.hidden = true;
  });

  return (next: ViewState) => {
    if (next.distance === state.distance && next.grade === state.grade) return;
    state = next;
    render();
  };
}
