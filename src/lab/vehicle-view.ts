import type { DriverInput, Gear } from "../physics";
import type { RoadView } from "./road-view";

export type CameraView = "driver" | "pedals" | "shifter" | "gauges" | "rear" | "exterior" | "engine";
export type RenderQuality = "low" | "standard" | "high";
export type Lighting = "day" | "sunset" | "night";
export type Point = [number, number, number];

export interface CockpitFrame extends RoadView {
  rpm: number;
  speed: number;
  time: number;
  running: boolean;
  stalled: boolean;
  stallPulse: number;
  reducedMotion: boolean;
  gear: Gear;
  pedals: Pick<DriverInput, "clutch" | "brake" | "throttle" | "handbrake">;
}

export interface ViewOptions {
  view: CameraView;
  quality: RenderQuality;
  lighting: Lighting;
  seatHeight: number;
  seatReach: number;
  fieldOfView: number;
  steering: number;
}
