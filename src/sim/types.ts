export type Mode = "B" | "Color" | "PW" | "CW" | "M" | "TDI";
export type View = "PLAX" | "PSAX" | "A4C";
export type Scenario = "normal" | "mr" | "as";
export type Source = "model" | "reference";
export type Vec3 = [number, number, number];
/** Local skin translation in cm; rotations in degrees relative to each view's teaching preset. */
export interface Probe {
  x: number;
  y: number;
  rotation: number;
  tilt: number;
  rock: number;
  contact: number;
}
export interface Settings {
  depth: number;
  gain: number;
  dynamicRange: number;
  frequency: number;
  focus: number;
  sectorWidth: number;
  tgc: [number, number, number];
  prf: number;
  baseline: number;
  wallFilter: number;
  invert: boolean;
  colorGain: number;
  persistence: number;
  roiLateral: number;
  roiDepth: number;
  roiWidth: number;
  roiHeight: number;
  sampleDepth: number;
  sampleWidth: number;
  gateLateral: number;
  sweepSpeed: number;
  velocityScale: number;
}
export interface SimState {
  mode: Mode;
  view: View;
  scenario: Scenario;
  source: Source;
  probe: Probe;
  settings: Settings;
  heartRate: number;
}
export interface TissueSample {
  echo: number;
  structure: string;
  flow: Vec3;
  tissueVelocity: Vec3;
}
export interface Plane {
  origin: Vec3;
  forward: Vec3;
  right: Vec3;
  normal: Vec3;
}
export interface Acquisition {
  velocity: number;
  target: string;
  valid: boolean;
  tissueVelocity: number;
  quality: number;
}
export interface SpectralSample {
  measuredVelocity: number;
  displayedVelocity: number;
  valid: boolean;
  aliased: boolean;
  clipped: boolean;
  target: string;
  nyquist: number;
  mode: Mode;
  source: Source;
  gradientEligible: boolean;
  quality: number;
}
export const DEFAULT_SETTINGS: Settings = {
  depth: 18,
  gain: 56,
  dynamicRange: 65,
  frequency: 2.5,
  focus: 10,
  sectorWidth: 72,
  tgc: [50, 50, 50],
  prf: 4000,
  baseline: 0,
  wallFilter: 5,
  invert: false,
  colorGain: 65,
  persistence: 25,
  roiLateral: 0,
  roiDepth: 0.55,
  roiWidth: 0.65,
  roiHeight: 0.45,
  sampleDepth: 10,
  sampleWidth: 5,
  gateLateral: 0,
  sweepSpeed: 50,
  velocityScale: 4,
};
export function initialState(): SimState {
  return {
    mode: "B",
    view: "A4C",
    scenario: "normal",
    source: "model",
    probe: { x: 0, y: 0, rotation: 0, tilt: 0, rock: 0, contact: 85 },
    settings: { ...DEFAULT_SETTINGS, tgc: [...DEFAULT_SETTINGS.tgc] },
    heartRate: 72,
  };
}
