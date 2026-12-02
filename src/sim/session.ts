import type { SimState, Settings } from "./types";
export interface SessionStep {
  at: number;
  phase: number;
  state: SimState;
}
export interface TrainingSession {
  version: 1;
  createdAt: string;
  durationMs: number;
  steps: SessionStep[];
}
const fail = (): never => {
  throw new Error(
    "فایل تمرین نامعتبر است؛ فقط فایل صادرشده از EchoLab را وارد کنید.",
  );
};
const record = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : fail();
const number = (v: unknown, min: number, max: number): number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max
    ? v
    : fail();
export function validateState(value: unknown): SimState {
  const r = record(value),
    p = record(r.probe),
    s = record(r.settings);
  if (
    !["B", "Color", "PW", "CW", "M", "TDI"].includes(String(r.mode)) ||
    !["PLAX", "PSAX", "A4C"].includes(String(r.view)) ||
    !["normal", "mr", "as"].includes(String(r.scenario)) ||
    !["model", "reference"].includes(String(r.source))
  )
    fail();
  const settings = {} as Settings;
  const bounds: Record<
    Exclude<keyof Settings, "invert" | "tgc">,
    [number, number]
  > = {
    depth: [8, 24],
    gain: [0, 100],
    dynamicRange: [40, 90],
    frequency: [1.5, 5],
    focus: [1, 24],
    sectorWidth: [40, 90],
    prf: [100, 16000],
    baseline: [-0.49, 0.49],
    wallFilter: [0, 100],
    colorGain: [0, 100],
    persistence: [0, 100],
    sampleDepth: [1, 24],
    sampleWidth: [1, 15],
    gateLateral: [-1, 1],
    sweepSpeed: [20, 150],
    velocityScale: [0.1, 8],
    roiLateral: [-1, 1],
    roiDepth: [0, 1],
    roiWidth: [0.1, 1],
    roiHeight: [0.1, 1],
  };
  for (const [key, [min, max]] of Object.entries(bounds))
    Object.assign(settings, { [key]: number(s[key], min, max) });
  if (
    typeof s.invert !== "boolean" ||
    !Array.isArray(s.tgc) ||
    s.tgc.length !== 3
  )
    fail();
  settings.invert = s.invert as boolean;
  settings.tgc = (s.tgc as unknown[]).map((v) => number(v, 0, 100)) as [
    number,
    number,
    number,
  ];
  if (settings.sampleDepth > settings.depth) fail();
  return {
    mode: r.mode as SimState["mode"],
    view: r.view as SimState["view"],
    scenario: r.scenario as SimState["scenario"],
    source: r.source as SimState["source"],
    heartRate: number(r.heartRate, 40, 160),
    probe: {
      x: number(p.x, -3, 3),
      y: number(p.y, -3, 3),
      rotation: number(p.rotation, -90, 90),
      tilt: number(p.tilt, -35, 35),
      rock: number(p.rock, -35, 35),
      contact: number(p.contact, 0, 100),
    },
    settings,
  };
}
function validateSteps(input: unknown): SessionStep[] {
  if (!Array.isArray(input) || !input.length || input.length > 6000) fail();
  let last = -1;
  return (input as unknown[]).map((value) => {
    const r = record(value),
      at = number(r.at, 0, 600000);
    if (at < last) fail();
    last = at;
    const state = validateState(r.state);
    if (state.source !== "model") fail();
    return { at, phase: number(r.phase, 0, 1), state };
  });
}
export function parseSession(text: string): TrainingSession {
  if (text.length > 8_000_000) fail();
  const r = record(JSON.parse(text));
  if (r.version !== 1) fail();
  const steps = validateSteps(r.steps);
  const duration = number(r.durationMs, 0, 600000);
  if (duration < steps[steps.length - 1].at) fail();
  return {
    version: 1,
    createdAt: typeof r.createdAt === "string" ? r.createdAt.slice(0, 80) : "",
    durationMs: duration,
    steps,
  };
}
export function createSession(steps: SessionStep[]): TrainingSession {
  const safe = validateSteps(steps);
  return {
    version: 1,
    createdAt: new Date().toISOString(),
    durationMs: safe[safe.length - 1].at,
    steps: safe,
  };
}
export function frameAt(
  session: TrainingSession,
  elapsed: number,
): SessionStep {
  let lo = 0,
    hi = session.steps.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (session.steps[mid].at <= elapsed) lo = mid;
    else hi = mid - 1;
  }
  return session.steps[lo];
}
