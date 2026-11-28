import vehicleUrl from "./assets/murasama-nsx.glb?url";
import wheelUrl from "./assets/murasama-wheel.webp?url";
import type { CameraView, Point } from "./vehicle-view";

interface CameraPose {
  position: Point;
  target: Point;
  fov: number;
}

interface Gauge {
  position: Point;
  radius: number;
  sweep: [number, number];
  maximum: number;
}

export interface VehicleViewConfig {
  url: string;
  wheelTexture: string;
  dimensions: { length: number; width: number; height: number };
  steeringNode: string;
  engineCoverNode: string;
  dialMaterial: string;
  steeringAxis: Point;
  cameras: Record<CameraView, CameraPose>;
  gauges: Record<"tach" | "speed" | "fuel", Gauge>;
  shifter: Point;
  handbrake: Point;
  pedals: Record<"clutch" | "brake" | "throttle", Point>;
  wheels: Point[];
  tireRadius: number;
  tireWidth: number;
  mirrors: { position: Point; direction: Point; width: number; height: number; yaw: number; surfaceNode?: string }[];
}

// Visual coordinates in metres. Names and dial locations refer to the supplied GLB.
// Engine, transmission and mass are owned by the independent MT physics configuration.
export const nsx: VehicleViewConfig = {
  url: vehicleUrl,
  wheelTexture: wheelUrl,
  dimensions: { length: 4.64, width: 1.95, height: 1.12 },
  steeringNode: "SteeringWheel",
  engineCoverNode: "WIS31_s_0",
  dialMaterial: "Interior and instrument atlas",
  steeringAxis: [0, .27, .963],
  cameras: {
    driver: { position: [.35, .925, .31], target: [.35, .54, -7], fov: 49 },
    pedals: { position: [.350, .247, -.455], target: [.325, .167, -.76], fov: 56 },
    shifter: { position: [.35, .89, .13], target: [.025, .46, -.28], fov: 53 },
    gauges: { position: [.35, .80, -.30], target: [.35, .68, -.50], fov: 59 },
    rear: { position: [.408, .991, .18], target: [.05, .98, 3], fov: 53 },
    exterior: { position: [4.50, 2.33, 4.7], target: [0, .53, -.37], fov: 49 },
    engine: { position: [-1.25, 1.77, 2.68], target: [0, .37, .90], fov: 49 },
  },
  gauges: {
    tach: { position: [.4029, .6801, -.4953], radius: .028, sweep: [136, -129], maximum: 10000 },
    speed: { position: [.3119, .6800, -.4958], radius: .028, sweep: [136, -129], maximum: 320 },
    fuel: { position: [.4701, .6936, -.5026], radius: .014, sweep: [105, -105], maximum: 1 },
  },
  shifter: [.014, .427, -.32],
  handbrake: [.072, .355, .08],
  pedals: { clutch: [.245, .279, -.706], brake: [.354, .285, -.71], throttle: [.460, .262, -.724] },
  wheels: [[-.755, .325, -1.28], [.755, .325, -1.28], [-.765, .325, 1.34], [.765, .325, 1.34]],
  tireRadius: .325,
  tireWidth: .25,
  mirrors: [
    { position: [0, 1.008, -.435], direction: [-.095, -.027, 1], width: .192, height: .053, yaw: .17 },
    { position: [-.873, .793, -.53], direction: [-.36, -.085, 1], width: .158, height: .094, yaw: 0, surfaceNode: "LeftMirrorGlass" },
    { position: [.873, .793, -.53], direction: [.28, -.085, 1], width: .158, height: .094, yaw: 0, surfaceNode: "RightMirrorGlass" },
  ],
};
