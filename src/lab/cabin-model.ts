import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { VehicleViewConfig } from "./vehicle-config";
import type { CameraView, CockpitFrame, Point } from "./vehicle-view";

const radians = T.MathUtils.degToRad;
const rubber = new T.MeshStandardMaterial({ color: 0x171718, roughness: .96 });
const vinyl = new T.MeshStandardMaterial({ color: 0x252529, roughness: .73 });
const steel = new T.MeshStandardMaterial({ color: 0xa3a8ab, metalness: .68, roughness: .35 });
const dialRed = new T.MeshBasicMaterial({ color: 0xf26a49, toneMapped: false });
const pivotCap = new T.MeshStandardMaterial({ color: 0x302526, roughness: .49 });

function roundedRectangle(width: number, height: number, radius: number) {
  const shape = new T.Shape();
  const x = width / 2;
  const y = height / 2;
  shape.moveTo(-x + radius, -y);
  shape.lineTo(x - radius, -y);
  shape.quadraticCurveTo(x, -y, x, -y + radius);
  shape.lineTo(x, y - radius);
  shape.quadraticCurveTo(x, y, x - radius, y);
  shape.lineTo(-x + radius, y);
  shape.quadraticCurveTo(-x, y, -x, y - radius);
  shape.lineTo(-x, -y + radius);
  shape.quadraticCurveTo(-x, -y, -x + radius, -y);
  return shape;
}

function trim(width: number, height: number, depth: number, material: T.Material, radius: number) {
  return new T.Mesh(new T.ExtrudeGeometry(roundedRectangle(width, height, radius), {
    depth, bevelEnabled: true, bevelSize: .002, bevelThickness: .002, bevelSegments: 2, curveSegments: 4,
  }), material);
}

function pedal(position: Point, width: number, length: number) {
  const hinge = new T.Group();
  hinge.position.set(...position);
  const arm = new T.Mesh(new T.CylinderGeometry(.006, .008, .098, 8), steel);
  arm.position.set(0, -.042, -.019);
  arm.rotation.x = .30;
  const pad = trim(width, length, .006, rubber, .008);
  pad.position.set(0, -.098, .004);
  pad.rotation.x = -.16;
  const ribs = Array.from({ length: 7 }, (_, i) =>
    new T.BoxGeometry(width - .012, .002, .002).translate(0, (i - 3) * length / 9, .009));
  pad.add(new T.Mesh(mergeGeometries(ribs), vinyl));
  hinge.add(arm, pad);
  return hinge;
}

function shifter(position: Point) {
  const base = new T.Group();
  base.position.set(...position);
  const boot = new T.Mesh(new T.LatheGeometry([
    new T.Vector2(.055, 0), new T.Vector2(.046, .010), new T.Vector2(.032, .012),
    new T.Vector2(.036, .016), new T.Vector2(.023, .020), new T.Vector2(.026, .023),
    new T.Vector2(.014, .038), new T.Vector2(.009, .041),
  ], 20), rubber);
  const lever = new T.Group();
  const shaft = new T.Mesh(new T.CylinderGeometry(.008, .009, .09, 12), steel);
  shaft.position.y = .052;
  const handle = new T.Mesh(new T.SphereGeometry(.027, 16, 12), vinyl);
  handle.scale.set(.9, 1.15, 1);
  handle.position.y = .103;
  lever.add(boot, shaft, handle);
  base.add(trim(.115, .105, .004, vinyl, .018).rotateX(-Math.PI / 2), lever);
  return { base, lever };
}

function parkingLever(position: Point) {
  const lever = new T.Group();
  lever.position.set(...position);
  const stem = trim(.034, .16, .024, vinyl, .012);
  stem.rotateX(-Math.PI / 2).position.set(0, 0, -.077);
  const release = new T.Mesh(new T.CylinderGeometry(.010, .010, .018, 12), steel);
  release.rotateX(Math.PI / 2).position.set(0, .014, -.165);
  lever.add(stem, release);
  return lever;
}

function needle(gauge: VehicleViewConfig["gauges"]["tach"]) {
  const holder = new T.Group();
  holder.position.set(...gauge.position);
  holder.rotation.x = -.64;
  const profile = new T.Shape();
  profile.moveTo(-.0017, -.003);
  profile.lineTo(.0017, -.003);
  profile.lineTo(.00045, gauge.radius);
  profile.lineTo(-.00045, gauge.radius);
  const pointer = new T.Mesh(new T.ShapeGeometry(profile), dialRed);
  holder.add(pointer, new T.Mesh(new T.SphereGeometry(.0034, 9, 6), pivotCap));
  return {
    holder,
    update(value: number) {
      const [zero, full] = gauge.sweep;
      pointer.rotation.z = radians(T.MathUtils.lerp(zero, full, T.MathUtils.clamp(value / gauge.maximum, 0, 1)));
    },
  };
}

function indicator(kind: "parking" | "engine") {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 24;
  const context = canvas.getContext("2d");
  if (context) {
    context.strokeStyle = context.fillStyle = "#fff";
    context.lineWidth = 2.4;
    if (kind === "parking") {
      context.beginPath();
      context.arc(32, 12, 8, 0, Math.PI * 2);
      context.stroke();
      context.font = "bold 12px sans-serif";
      context.textAlign = "center";
      context.fillText("P", 32, 16.5);
    } else {
      context.strokeRect(23, 6, 19, 13);
      context.fillRect(19, 10, 5, 5);
      context.fillRect(28, 3, 9, 3);
      context.fillRect(42, 8, 4, 9);
    }
  }
  const material = new T.MeshBasicMaterial({
    map: new T.CanvasTexture(canvas), transparent: true, color: 0x321719, toneMapped: false,
  });
  const lamp = new T.Mesh(new T.PlaneGeometry(.016, .005), material);
  return { lamp, material };
}

function wheels(config: VehicleViewConfig) {
  const texture = new T.TextureLoader().load(config.wheelTexture);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  const face = new T.MeshStandardMaterial({ map: texture, roughness: .62 });
  const radius = config.tireRadius;
  const half = config.tireWidth / 2;
  const tire = new T.LatheGeometry([
    new T.Vector2(radius * .70, -half), new T.Vector2(radius * .96, -half),
    new T.Vector2(radius, -.68 * half), new T.Vector2(radius, .68 * half),
    new T.Vector2(radius * .96, half), new T.Vector2(radius * .70, half),
  ], 26).rotateZ(Math.PI / 2);
  const rim = new T.CircleGeometry(radius * .985, 30).rotateY(Math.PI / 2);
  return config.wheels.map(([x, y, z]) => {
    const steer = new T.Group();
    steer.position.set(x, y, z);
    const spin = new T.Group();
    const outer = new T.Mesh(rim, face);
    outer.position.x = Math.sign(x) * (half + .001);
    if (x < 0) outer.rotation.y = Math.PI;
    const back = new T.Mesh(new T.CircleGeometry(radius * .71, 26), rubber);
    back.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2;
    back.position.x = -Math.sign(x) * half;
    spin.add(new T.Mesh(tire, rubber), outer, back);
    steer.add(spin);
    return { steer, spin };
  });
}

function mirrors(model: T.Object3D, config: VehicleViewConfig) {
  return config.mirrors.map(spec => {
    const { position, direction, width, height, yaw } = spec;
    const material = new T.MeshBasicMaterial({ color: 0x777e84, toneMapped: false });
    const group = new T.Group();
    group.position.set(...position);
    group.rotation.y = yaw;
    const existing = spec.surfaceNode ? model.getObjectByName(spec.surfaceNode) : undefined;
    if (existing instanceof T.Mesh) {
      // Reuse the source reflector's outline. Map the rear camera in its local XY plane.
      const geometry: T.BufferGeometry = existing.geometry;
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox!;
      const vertices = geometry.getAttribute("position");
      const uv = new Float32Array(vertices.count * 2);
      for (let i = 0; i < vertices.count; i++) {
        uv[2 * i] = 1 - (vertices.getX(i) - min.x) / (max.x - min.x);
        uv[2 * i + 1] = (vertices.getY(i) - min.y) / (max.y - min.y);
      }
      geometry.setAttribute("uv", new T.BufferAttribute(uv, 2));
      existing.material = material;
    } else {
      const geometry = new T.ShapeGeometry(roundedRectangle(width, height, .010));
      const vertices = geometry.getAttribute("position");
      const uv = geometry.getAttribute("uv");
      for (let i = 0; i < vertices.count; i++) uv.setXY(i, .5 - vertices.getX(i) / width, .5 + vertices.getY(i) / height);
      const surface = new T.Mesh(geometry, material);
      surface.position.z = .006;
      group.add(trim(width + .016, height + .016, .003, vinyl, .018), surface);
    }
    const camera = new T.PerspectiveCamera(32, width / height, .1, 300);
    camera.position.set(...position);
    return { group, material, camera, direction: new T.Vector3(...direction), target: null as T.WebGLRenderTarget | null };
  });
}

export function mountCabin(root: T.Group, model: T.Object3D, config: VehicleViewConfig) {
  const steering = model.getObjectByName(config.steeringNode);
  const steeringRest = steering?.quaternion.clone();
  const gaugeMaterials = new Set<T.MeshStandardMaterial>();
  const diffuseMaterials = new Map<T.MeshStandardMaterial, T.MeshLambertMaterial>();
  const materialBindings: { mesh: T.Mesh; material: T.MeshStandardMaterial }[] = [];
  model.traverse(node => {
    if (node instanceof T.Mesh && node.material instanceof T.MeshStandardMaterial) {
      const material = node.material;
      if (material.name === config.dialMaterial) gaugeMaterials.add(material);
      materialBindings.push({ mesh: node, material });
      if (!diffuseMaterials.has(material)) {
        diffuseMaterials.set(material, new T.MeshLambertMaterial({
          map: material.map, color: material.color, opacity: material.opacity, side: material.side,
          transparent: material.transparent, depthWrite: material.depthWrite,
          emissive: material.emissive, emissiveMap: material.emissiveMap,
        }));
      }
    }
  });
  const steeringAxis = new T.Vector3(...config.steeringAxis).normalize();
  const steeringRotation = new T.Quaternion();
  const gearstick = shifter(config.shifter);
  const parking = parkingLever(config.handbrake);
  const clutch = pedal(config.pedals.clutch, .055, .050);
  const brake = pedal(config.pedals.brake, .056, .049);
  const throttle = pedal(config.pedals.throttle, .041, .081);
  const rest = trim(.077, .15, .005, rubber, .012);
  rest.position.set(.168, .144, -.700);
  rest.rotation.x = -.49;
  const mat = trim(.37, .35, .005, rubber, .05);
  mat.rotateX(-Math.PI / 2).position.set(.358, .088, -.56);
  const visor = trim(.29, .075, .009, vinyl, .024);
  visor.rotateX(-1.24).position.set(.38, 1.055, -.336);
  const passengerVisor = visor.clone();
  passengerVisor.position.x = -.385;
  const footwellLight = new T.PointLight(0xffeccf, .16, .9, 2);
  footwellLight.position.set(.398, .296, -.41);
  const driverColumn = new T.Mesh(new T.CylinderGeometry(.024, .031, .125, 12), vinyl);
  driverColumn.position.set(.352, .628, -.434);
  driverColumn.rotation.x = Math.PI / 2 - .15;
  const tach = needle(config.gauges.tach);
  const speed = needle(config.gauges.speed);
  const fuel = needle(config.gauges.fuel);
  const parkingLamp = indicator("parking");
  const engineLamp = indicator("engine");
  parkingLamp.lamp.position.set(.338, .640, -.467);
  engineLamp.lamp.position.set(.366, .640, -.467);
  const wheelSet = wheels(config);
  const mirrorSet = mirrors(model, config);
  const bodyMaterials = materialBindings.filter(({ mesh, material }) => mesh.material === material);
  root.add(model, gearstick.base, parking, clutch, brake, throttle, rest, mat, driverColumn,
    visor, passengerVisor, footwellLight,
    tach.holder, speed.holder, fuel.holder, parkingLamp.lamp, engineLamp.lamp);
  for (const wheel of wheelSet) root.add(wheel.steer);
  for (const mirror of mirrorSet) root.add(mirror.group, mirror.camera);
  const engineCover = model.getObjectByName(config.engineCoverNode);
  const pattern = [[0, 0], [-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1]];

  return {
    mirrors: mirrorSet,
    setLightweight(enabled: boolean) {
      for (const {mesh, material} of bodyMaterials) {
        mesh.material = enabled ? diffuseMaterials.get(material)! : material;
      }
    },
    update(frame: CockpitFrame, steer: number, night: boolean, view: CameraView, delta: number) {
      if (steering && steeringRest) {
        steering.quaternion.copy(steeringRest).multiply(steeringRotation.setFromAxisAngle(steeringAxis, steer * -1.65));
      }
      const [row, column] = pattern[frame.gear];
      const blend = frame.reducedMotion ? 1 : 1 - Math.exp(-24 * delta);
      gearstick.lever.rotation.x = T.MathUtils.lerp(gearstick.lever.rotation.x, row * .25, blend);
      gearstick.lever.rotation.z = T.MathUtils.lerp(gearstick.lever.rotation.z, -column * .25, blend);
      parking.rotation.x = -.05 + frame.pedals.handbrake * .42;
      clutch.rotation.x = frame.pedals.clutch * .43;
      brake.rotation.x = frame.pedals.brake * .40;
      throttle.rotation.x = frame.pedals.throttle * .34;
      tach.update(frame.rpm);
      speed.update(Math.abs(frame.speed) * 3.6);
      fuel.update(.74); // This training model does not simulate fuel consumption.
      dialRed.color.setHex(night ? 0xff9259 : 0xf26a49);
      for (const material of gaugeMaterials) {
        material.emissiveIntensity = night ? .65 : .15;
        diffuseMaterials.get(material)!.emissiveIntensity = material.emissiveIntensity;
      }
      parkingLamp.material.color.setHex(frame.pedals.handbrake > 0 ? 0xff593e : 0x321719);
      engineLamp.material.color.setHex(frame.stalled ? 0xff9a3b : 0x321719);
      if (engineCover) engineCover.visible = view !== "engine";
      footwellLight.intensity = view === "pedals" ? .58 : .035;
      for (const [index, wheel] of wheelSet.entries()) {
        wheel.steer.rotation.y = index < 2 ? -steer * .45 : 0;
        wheel.spin.rotation.x = -frame.distance / config.tireRadius;
      }
    },
  };
}
