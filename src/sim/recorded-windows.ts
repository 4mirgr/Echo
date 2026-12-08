import type { Probe, Scenario, View } from "./types";

export type WindowName =
  "apical" | "parasternal" | "subcostal" | "suprasternal";

export const windows: Record<
  WindowName,
  { label: string; anchor: [number, number] }
> = {
  apical: { label: "اپیکال", anchor: [179, 163] },
  parasternal: { label: "پاراسترنال", anchor: [158, 123] },
  subcostal: { label: "ساب‌کوستال", anchor: [150, 178] },
  suprasternal: { label: "سوپراسترنال", anchor: [150, 45] },
};

interface ClinicalStudy {
  filename: string;
  label: string;
  title: string;
  // Only these recordings have a corresponding simulated scenario and plane.
  modelView?: View;
  scenario: Scenario;
  plane?: { window: WindowName; rotation: number; tilt: number };
}

export const clinicalStudies: ClinicalStudy[] = [
  {
    filename: "a4c-normal.webm",
    label: "A4C",
    title: "چهارحفره‌ای اپیکال · طبیعی",
    modelView: "A4C",
    scenario: "normal",
    plane: { window: "apical", rotation: 0, tilt: 0 },
  },
  {
    filename: "plax-normal.webm",
    label: "PLAX",
    title: "محور بلند پاراسترنال · طبیعی",
    modelView: "PLAX",
    scenario: "normal",
    plane: { window: "parasternal", rotation: 0, tilt: 0 },
  },
  {
    filename: "psax-papillary-normal.webm",
    label: "PSAX · PAP",
    title: "محور کوتاه · سطح عضلات پاپیلری",
    modelView: "PSAX",
    scenario: "normal",
    plane: { window: "parasternal", rotation: 90, tilt: 0 },
  },
  {
    filename: "plax-color-mr.webm",
    label: "PLAX · MR",
    title: "محور بلند · نارسایی میترال با داپلر رنگی",
    modelView: "PLAX",
    scenario: "mr",
  },
  {
    filename: "a2c-normal.webm",
    label: "A2C",
    title: "دوحفره‌ای اپیکال · طبیعی",
    scenario: "normal",
    plane: { window: "apical", rotation: 60, tilt: 0 },
  },
  {
    filename: "a3c-normal.webm",
    label: "A3C",
    title: "سه‌حفره‌ای اپیکال · طبیعی",
    scenario: "normal",
    plane: { window: "apical", rotation: 120, tilt: 0 },
  },
  {
    filename: "a5c-normal.webm",
    label: "A5C",
    title: "پنج‌حفره‌ای اپیکال · طبیعی",
    scenario: "normal",
    plane: { window: "apical", rotation: 0, tilt: 20 },
  },
  {
    filename: "psax-apical-normal.webm",
    label: "PSAX · APEX",
    title: "محور کوتاه پاراسترنال · سطح اپکس",
    scenario: "normal",
    plane: { window: "parasternal", rotation: 90, tilt: 22 },
  },
  {
    filename: "subcostal-normal.webm",
    label: "Subcostal",
    title: "ساب‌کوستال · طبیعی",
    scenario: "normal",
    plane: { window: "subcostal", rotation: 0, tilt: 0 },
  },
  {
    filename: "suprasternal-normal.webm",
    label: "Suprasternal",
    title: "سوپراسترنال · طبیعی",
    scenario: "normal",
    plane: { window: "suprasternal", rotation: 0, tilt: 0 },
  },
];

export const planeStudies = clinicalStudies.filter((study) => !!study.plane);
export interface RecordedPose {
  window: WindowName;
  probe: Probe;
}

export function recordedPreset(window: WindowName = "apical"): RecordedPose {
  return {
    window,
    probe: { x: 0, y: 0, rotation: 0, tilt: 0, rock: 0, contact: 85 },
  };
}

export function placeRecordedProbe(
  pose: RecordedPose,
  x: number,
  y: number,
): RecordedPose {
  const keys = Object.keys(windows) as WindowName[];
  const distance = (key: WindowName) =>
    Math.hypot(x - windows[key].anchor[0], y - windows[key].anchor[1]);
  const window = keys.reduce((a, b) => (distance(a) <= distance(b) ? a : b));
  const anchor = windows[window].anchor;
  const offset = (v: number) => Math.max(-3, Math.min(3, Math.round(v) / 10));
  return {
    window,
    probe: {
      ...pose.probe,
      x: offset(x - anchor[0]),
      y: offset(y - anchor[1]),
    },
  };
}

/** Relative teaching poses. Original recordings contain no calibrated probe tracking. */
export function matchRecordedPlane(pose: RecordedPose) {
  const p = pose.probe;
  const candidates = planeStudies.filter(
    (study) => study.plane!.window === pose.window,
  );
  const error = (study: ClinicalStudy) =>
    Math.hypot(
      p.x / 1.15,
      p.y / 1.15,
      (p.rotation - study.plane!.rotation) / 18,
      (p.tilt - study.plane!.tilt) / 8,
      p.rock / 12,
    );
  const nearest = candidates.reduce((a, b) => (error(a) <= error(b) ? a : b));
  const delta = error(nearest);
  const quality = Math.max(0, 1 - delta / 2) * Math.min(1, p.contact / 60);
  return { nearest, quality, acquired: p.contact >= 40 && delta <= 1 };
}
