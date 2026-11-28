import type {
  Acquisition,
  Plane,
  Scenario,
  SimState,
  TissueSample,
  Vec3,
} from "./types";

/**
 * Analytic teaching anatomy, in cm. This is one animated 3-D scene shared by
 * every scan plane, not a morph between hand-drawn views or a wave solver.
 * Phase 0 is end-diastole/QRS; reference tissue speeds are for 72 bpm.
 */
const RAD = Math.PI / 180;
const REFERENCE_HZ = 72 / 60;
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: Vec3, n: number): Vec3 => [a[0] * n, a[1] * n, a[2] * n];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: Vec3): Vec3 => mul(a, 1 / (Math.hypot(...a) || 1));
const clamp = (x: number, low: number, high: number) =>
  Math.min(high, Math.max(low, x));
const phaseOf = (phase: number) => ((phase % 1) + 1) % 1;

function rotate(vector: Vec3, axis: Vec3, degrees: number): Vec3 {
  const angle = degrees * RAD;
  return add(
    add(
      mul(vector, Math.cos(angle)),
      mul(cross(axis, vector), Math.sin(angle)),
    ),
    mul(axis, dot(axis, vector) * (1 - Math.cos(angle))),
  );
}

/** Rotation spins the plane; tilt sweeps out-of-plane; rock sweeps in-plane. */
export function getPlane(state: SimState): Plane {
  let origin: Vec3;
  let forward: Vec3;
  let right: Vec3;
  if (state.view === "PSAX") {
    origin = [0.7, 0, -9];
    forward = [0, 0, 1];
    right = [1, 0, 0];
  } else if (state.view === "PLAX") {
    origin = [0.7, -6.5, -7.8];
    forward = [0, 0.64018439966448, 0.76822127959738];
    right = [0, 0.76822127959738, -0.64018439966448];
  } else {
    origin = [0.7, -10, 0];
    forward = [0, 1, 0];
    right = [1, 0, 0];
  }
  // Translations follow the preset's skin tangent axes; rotations do not
  // accidentally drag the contact point through the chest.
  const skinNormal = unit(cross(right, forward));
  origin = add(
    origin,
    add(mul(right, state.probe.x), mul(skinNormal, state.probe.y)),
  );
  right = rotate(right, forward, state.probe.rotation);
  let normal = unit(cross(right, forward));
  forward = rotate(forward, right, state.probe.tilt);
  normal = rotate(normal, right, state.probe.tilt);
  forward = rotate(forward, normal, state.probe.rock);
  right = rotate(right, normal, state.probe.rock);
  forward = unit(forward);
  right = unit(right);
  return { origin, forward, right, normal: unit(cross(right, forward)) };
}

export function scanPoint(
  state: SimState,
  angleRadians: number,
  depthCm: number,
): Vec3 {
  const plane = getPlane(state);
  return add(
    plane.origin,
    mul(
      add(
        mul(plane.forward, Math.cos(angleRadians)),
        mul(plane.right, Math.sin(angleRadians)),
      ),
      depthCm,
    ),
  );
}

/** Image-window quality is separate from a physiologic velocity value. */
export function viewQuality(state: SimState): number {
  const p = state.probe;
  const windowPenalty = p.x ** 2 / 10 + p.y ** 2 / 7;
  const orientationPenalty =
    (p.tilt / 40) ** 2 + (p.rock / 42) ** 2 + (p.rotation / 120) ** 2;
  return (
    clamp(p.contact / 100, 0, 1) * Math.exp(-windowPenalty - orientationPenalty)
  );
}

interface Motion {
  contraction: number;
  derivative: number;
}
function motion(phase: number): Motion {
  if (phase >= 0.04 && phase < 0.4) {
    const u = (phase - 0.04) / 0.36;
    return {
      contraction: 0.5 - 0.5 * Math.cos(Math.PI * u),
      derivative: (Math.PI * Math.sin(Math.PI * u)) / 0.72,
    };
  }
  if (phase >= 0.4 && phase < 0.85) {
    const u = (phase - 0.4) / 0.45;
    return {
      contraction: 0.5 + 0.5 * Math.cos(Math.PI * u),
      derivative: (-Math.PI * Math.sin(Math.PI * u)) / 0.9,
    };
  }
  return { contraction: 0, derivative: 0 };
}

function pulse(phase: number, begin: number, end: number): number {
  return phase > begin && phase < end
    ? Math.sin((Math.PI * (phase - begin)) / (end - begin))
    : 0;
}

interface Ellipsoid {
  center: Vec3;
  radius: Vec3;
  radiusDerivative: Vec3;
  wall: number;
  name: string;
}
function ventricle(right: boolean, contract: Motion): Ellipsoid {
  const base: Vec3 = right ? [1.9, 3.05, 2.15] : [1.85, 3.45, 1.65];
  const shortening: Vec3 = right ? [0.2, 0.1, 0.2] : [0.25, 0.12, 0.25];
  return {
    center: right ? [-1.45, -0.25, -0.55] : [0.75, -0.4, 0],
    radius: base.map(
      (r, i) => r * (1 - shortening[i] * contract.contraction),
    ) as Vec3,
    radiusDerivative: base.map(
      (r, i) => -r * shortening[i] * contract.derivative,
    ) as Vec3,
    wall: (right ? 0.3 : 0.5) + (right ? 0.09 : 0.18) * contract.contraction,
    name: right ? "RV" : "LV",
  };
}

function ellipsoidDistance(
  point: Vec3,
  body: Ellipsoid,
  outer = false,
  padding = 0,
): number {
  const wall = (outer ? body.wall : 0) + padding;
  let x = (point[0] - body.center[0]) / (body.radius[0] + wall);
  const y = (point[1] - body.center[1]) / (body.radius[1] + wall);
  let z = (point[2] - body.center[2]) / (body.radius[2] + wall);
  if (body.name === "LV") {
    // Broader basal contour, tapered asymmetric apex. Coordinates advect
    // with the chamber radii, preserving the analytic tissue derivative.
    const taper = Math.max(0.7, 1 + 0.1 * y - 0.08 * y * y);
    x = (x - 0.08 * y * y) / taper;
    z /= taper;
  } else if (body.name === "RV") {
    // The anterior RV wraps around the LV outer surface. LV ownership below
    // cuts the septal concavity out of this asymmetric free-wall envelope.
    x = (x + 0.18 * y + 0.08 * z * z) / Math.max(0.74, 1 - 0.12 * y * y);
  } else {
    x = (x - 0.12 * y) / Math.max(0.8, 1 + 0.07 * y);
    z /= Math.max(0.8, 1 - 0.04 * y);
  }
  return Math.sqrt(x * x + y * y + z * z);
}

function wallEcho(inner: number, outer: number, point: Vec3): number {
  const across = clamp((inner - 1) / Math.max(0.001, inner - outer), 0, 1);
  const fibers = Math.sin(point[0] * 2.3 + point[1] * 1.2 + point[2] * 3.1);
  return (
    0.28 +
    0.14 * Math.exp(-across * 7) +
    0.1 * across * across +
    0.09 * fibers * fibers
  );
}

function tissueSpeed(point: Vec3, body: Ellipsoid): Vec3 {
  // Analytic derivative of x(t)=center+normalizedCoordinate*radius(t),
  // converting cm/cycle -> m/s at the documented reference heart rate.
  return point.map(
    (p, i) =>
      ((((p - body.center[i]) * body.radiusDerivative[i]) / body.radius[i]) *
        REFERENCE_HZ) /
      100,
  ) as Vec3;
}

const zero = (): Vec3 => [0, 0, 0];
function tissue(
  echo: number,
  structure: string,
  tissueVelocity: Vec3 = zero(),
  flow: Vec3 = zero(),
): TissueSample {
  return { echo, structure, flow, tissueVelocity };
}

interface FlowField {
  flow: Vec3;
  target: string;
}
function flowField(
  point: Vec3,
  phase: number,
  scenario: Scenario,
  chamber: string,
): FlowField {
  const [x, y, z] = point;
  const systole = pulse(phase, 0.06, 0.38);
  const filling =
    0.9 * pulse(phase, 0.5, 0.72) + 0.55 * pulse(phase, 0.82, 0.98);
  if (chamber === "aorta") {
    return {
      flow: mul(AORTIC_AXIS, (scenario === "as" ? 4.2 : 1.2) * systole),
      target: scenario === "as" ? "aortic-jet" : "aortic-outflow",
    };
  }
  if (
    scenario === "mr" &&
    systole > 0 &&
    (chamber === "LA" || chamber === "LV") &&
    y > 1.6 &&
    y < 5 &&
    Math.hypot((x - 0.75) / 0.75, z / 0.65) < 1
  ) {
    return {
      flow: [0, 4.8 * systole, 0.15 * systole],
      target: "mitral-regurgitation",
    };
  }
  if ((chamber === "LV" || chamber === "LA") && y > -2.9 && y < 2.8) {
    const radius = 0.55 + 0.1 * Math.max(0, 2.2 - y);
    const r = Math.hypot((x - 0.75) / radius, z / radius);
    if (r < 1)
      return {
        flow: [
          0,
          -filling *
            (0.45 + 0.55 * Math.exp(-(((y - 2.1) / 3.5) ** 2))) *
            (1 - 0.25 * r * r),
          0,
        ],
        target: "mitral-inflow",
      };
  }
  if (
    (chamber === "RV" || chamber === "RA") &&
    y > -2.5 &&
    y < 2.7 &&
    Math.hypot((x + 1.8) / 0.85, (z + 0.3) / 0.9) < 1
  ) {
    return { flow: [0, -0.6 * filling, 0], target: "tricuspid-inflow" };
  }
  return { flow: zero(), target: "none" };
}

const AORTIC_BASE: Vec3 = [0.75, 2.2, -1.1];
const AORTIC_AXIS = unit([-0.246, 0.961, -0.123]);
const AV_VALVES = [
  [0.75, 0, 2.15, 1.05, "mitral-valve"],
  [-1.8, -0.3, 2, 0.95, "tricuspid-valve"],
] as const;
const ATRIA: Ellipsoid[] = [
  {
    center: [0.9, 3.5, 0],
    radius: [1.5, 1.65, 1.45],
    radiusDerivative: zero(),
    wall: 0.18,
    name: "LA",
  },
  {
    center: [-1.8, 3.3, -0.3],
    radius: [1.5, 1.65, 1.5],
    radiusDerivative: zero(),
    wall: 0.17,
    name: "RA",
  },
];

const smooth = (u: number) => {
  const t = clamp(u, 0, 1);
  return t * t * (3 - 2 * t);
};
function valveOpening(phase: number) {
  if (phase < 0.08) return 0.8 * (1 - smooth(phase / 0.08));
  if (phase < 0.4) return 0;
  if (phase < 0.52) return 0.8 * smooth((phase - 0.4) / 0.12);
  return 0.8;
}

interface Chord {
  start: Vec3;
  end: Vec3;
}
interface Geometry {
  phase: number;
  lv: Ellipsoid;
  rv: Ellipsoid;
  opening: number;
  chordae: Chord[];
}

function capsuleDistanceSquared(point: Vec3, segment: Chord): number {
  const dx = segment.end[0] - segment.start[0];
  const dy = segment.end[1] - segment.start[1];
  const dz = segment.end[2] - segment.start[2];
  const px = point[0] - segment.start[0];
  const py = point[1] - segment.start[1];
  const pz = point[2] - segment.start[2];
  const t = clamp(
    (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz),
    0,
    1,
  );
  return (px - t * dx) ** 2 + (py - t * dy) ** 2 + (pz - t * dz) ** 2;
}

function papillarySample(
  point: Vec3,
  lv: Ellipsoid,
  chordae: Chord[],
): TissueSample | undefined {
  if (point[1] > -2.1 && point[1] < 1.2) {
    const x = (point[0] - lv.center[0]) / lv.radius[0];
    const y = (point[1] - lv.center[1]) / lv.radius[1];
    const z = (point[2] - lv.center[2]) / lv.radius[2];
    for (const side of [-1, 1]) {
      const r =
        ((x - side * 0.58) / 0.18) ** 2 +
        ((y + 0.15) / 0.33) ** 2 +
        ((z - side * 0.12) / 0.22) ** 2;
      if (r < 1)
        return tissue(
          0.56 + 0.12 * Math.max(0, 1 - r),
          "papillary-muscle",
          tissueSpeed(point, lv),
        );
    }
  }
  if (point[1] > -0.2 && point[1] < 2.2 && Math.abs(point[2]) < 0.6) {
    for (const chord of chordae) {
      if (capsuleDistanceSquared(point, chord) < 0.065 ** 2)
        return tissue(0.7, "chordae", tissueSpeed(point, lv));
    }
  }
  return undefined;
}

function thorax(point: Vec3): TissueSample | undefined {
  const [x, y, z] = point;
  if (Math.abs(x) > 6) return undefined;
  const apical = y > -9.25 && y < -6.1 && Math.abs(z) < 5;
  const anterior = z > -8.2 && z < -5.8 && Math.abs(y) < 6;
  if (!apical && !anterior) return undefined;
  const layer = apical
    ? y + 8.4 - 0.025 * (x * x + z * z)
    : z + 7.5 - 0.02 * (x * x + y * y);
  if (Math.abs(layer) < 0.055 || Math.abs(layer - 0.85) < 0.045)
    return tissue(0.28, "thoracic-fascia");
  return tissue(
    0.065 + 0.035 * Math.sin(x * 1.3 + y * 0.8 + z * 1.1) ** 2,
    "thoracic-tissue",
  );
}

// The scan renderer asks for tens of thousands of points at one phase. Cache
// private geometry, never returned samples, to avoid recreating chamber meshes
// for every pixel. This has no effect on the public functions' deterministic
// outputs, including interleaved spectrum history and scan phases.
let cachedGeometry: Geometry | undefined;
function geometryAt(phase: number) {
  if (cachedGeometry?.phase === phase) return cachedGeometry;
  const contract = motion(phase);
  const lv = ventricle(false, contract);
  const opening = valveOpening(phase);
  const chordae: Chord[] = [];
  for (const side of [-1, 1]) {
    const start: Vec3 = [
      lv.center[0] + side * 0.58 * lv.radius[0],
      lv.center[1] + 0.18 * lv.radius[1],
      side * 0.12 * lv.radius[2],
    ];
    for (const branch of [-1, 1]) {
      chordae.push({
        start,
        end: [
          0.75 + side * (0.25 + opening * 0.25),
          2.15 - (0.1 + opening * 0.7) * 0.72,
          branch * 0.12,
        ],
      });
    }
  }
  cachedGeometry = {
    phase,
    lv,
    rv: ventricle(true, contract),
    opening,
    chordae,
  };
  return cachedGeometry;
}

interface SceneSample {
  sample: TissueSample;
  target: string;
}
function sampleScene(
  point: Vec3,
  inputPhase: number,
  scenario: Scenario,
): SceneSample {
  const phase = phaseOf(inputPhase);
  const { lv, rv, opening, chordae } = geometryAt(phase);
  let sample: TissueSample | undefined;

  // Broad spatial rejection keeps the near field inexpensive and gives the
  // beam genuine chest-layer samples before it reaches the heart.
  if (
    point[1] < -5 ||
    point[1] > 5.7 ||
    Math.abs(point[0]) > 5 ||
    point[2] < -4 ||
    point[2] > 3.5
  ) {
    return {
      sample: thorax(point) ?? tissue(0.025, "background"),
      target: "none",
    };
  }

  // Aortic root is posterior to the A4C plane. A small anterior-posterior
  // probe tilt is needed to bring the LVOT into an apical five-chamber cut.
  if (point[1] > 1.5 && point[2] < -0.3 && point[2] > -2.5) {
    const aorticRelative = sub(point, AORTIC_BASE);
    const alongAorta = dot(aorticRelative, AORTIC_AXIS);
    const radialAorta = Math.hypot(
      ...sub(aorticRelative, mul(AORTIC_AXIS, alongAorta)),
    );
    if (alongAorta > -0.35 && alongAorta < 3.6 && radialAorta < 0.78) {
      if (radialAorta > 0.6) sample = tissue(0.55, "aortic-wall");
      else if (
        Math.abs(alongAorta - 0.15) < 0.085 &&
        radialAorta >
          (scenario === "as" ? 0.18 : 0.46) * pulse(phase, 0.06, 0.38)
      )
        sample = tissue(0.84, "aortic-valve");
      else sample = tissue(0.018, "aorta");
    }
  }

  // Finite thickness mitral/tricuspid leaflets close in systole and open
  // toward the ventricle in diastole. They occupy 3-D annular disks.
  if (!sample) {
    for (const [cx, cz, cy, radius, name] of AV_VALVES) {
      if (Math.abs(point[1] - cy) > 0.85) continue;
      const rho = Math.hypot(point[0] - cx, point[2] - cz);
      const leafletY = cy - (0.1 + opening * 0.7) * (1 - rho / radius);
      if (
        rho < radius &&
        rho > opening * 0.58 &&
        Math.abs(point[1] - leafletY) < 0.075
      ) {
        sample = tissue(0.79, name);
        break;
      }
    }
  }

  // Ventricular ownership changes at the AV junction; this avoids drawing
  // a closed ellipsoid end-cap across the model's atrioventricular orifice.
  if (!sample && point[1] < 2.25) {
    const lvInner = ellipsoidDistance(point, lv);
    const lvOuter = ellipsoidDistance(point, lv, true);
    if (lvInner <= 1)
      sample = papillarySample(point, lv, chordae) ?? tissue(0.018, "LV");
    else if (lvOuter <= 1)
      sample = tissue(
        wallEcho(lvInner, lvOuter, point),
        "myocardium",
        tissueSpeed(point, lv),
      );
    else {
      const rvInner = ellipsoidDistance(point, rv);
      const rvOuter = ellipsoidDistance(point, rv, true);
      if (rvInner <= 1) sample = tissue(0.02, "RV");
      else if (rvOuter <= 1)
        sample = tissue(
          wallEcho(rvInner, rvOuter, point) * 0.9,
          "myocardium",
          tissueSpeed(point, rv),
        );
      else if (
        ellipsoidDistance(point, lv, true, 0.12) <= 1 ||
        ellipsoidDistance(point, rv, true, 0.12) <= 1
      )
        sample = tissue(0.8, "pericardium");
    }
  }

  if (!sample && point[1] >= 2.05) {
    for (const atrium of ATRIA) {
      if (ellipsoidDistance(point, atrium) <= 1) {
        sample = tissue(0.018, atrium.name);
        break;
      }
      if (ellipsoidDistance(point, atrium, true) <= 1) {
        sample = tissue(0.39, "atrial-wall");
        break;
      }
    }
  }

  if (!sample) sample = tissue(0.025, "background");
  const field = flowField(point, phase, scenario, sample.structure);
  sample.flow = field.flow;
  return { sample, target: field.target };
}

export function sampleAnatomy(
  point: Vec3,
  phase: number,
  scenario: Scenario,
): TissueSample {
  return sampleScene(point, phase, scenario).sample;
}

/**
 * Model spectral envelope eligibility from actual samples on the selected ray.
 * PW samples the finite range gate; CW considers all depths. The returned
 * velocity is the strongest projected component, not a waveform chosen by view.
 */
export function getAcquisition(state: SimState, phase: number): Acquisition {
  const quality = viewQuality(state);
  const empty: Acquisition = {
    velocity: 0,
    tissueVelocity: 0,
    target: "none",
    valid: false,
    quality,
  };
  if (quality < 0.12 || state.source !== "model") return empty;
  const plane = getPlane(state);
  const angle =
    (clamp(state.settings.gateLateral, -1, 1) *
      state.settings.sectorWidth *
      RAD) /
    2;
  const beam = add(
    mul(plane.forward, Math.cos(angle)),
    mul(plane.right, Math.sin(angle)),
  );
  const isTissue = state.mode === "TDI";
  const isContinuous = state.mode === "CW";
  const gate = state.settings.sampleDepth;
  const halfGateCm = state.settings.sampleWidth / 20; // gate length mm -> half-length cm
  const begin = isContinuous ? 0.5 : gate - halfGateCm;
  // CW has no pulse-echo range selection. Changing the displayed B-mode
  // depth cannot remove a flow target farther along the same acoustic ray.
  const end = isContinuous ? 24 : gate + halfGateCm;
  if (!isContinuous && (gate < 0.5 || gate > state.settings.depth))
    return empty;
  let result = empty;
  const count = isContinuous
    ? Math.max(30, Math.ceil((end - begin) / 0.09))
    : 9;
  for (let i = 0; i < count; i++) {
    const depth = begin + ((end - begin) * i) / (count - 1);
    if (depth <= 0 || (!isContinuous && depth > state.settings.depth)) continue;
    const { sample, target } = sampleScene(
      add(plane.origin, mul(beam, depth)),
      phase,
      state.scenario,
    );
    const eligible = isTissue
      ? sample.structure === "myocardium"
      : target !== "none";
    if (!eligible) continue;
    // Positive means motion toward the probe, opposite the outgoing beam.
    const bloodVelocity = -dot(sample.flow, beam);
    const tissueVelocity =
      (-dot(sample.tissueVelocity, beam) * state.heartRate) / 72;
    const velocity = isTissue ? tissueVelocity : bloodVelocity;
    if (!result.valid || Math.abs(velocity) > Math.abs(result.velocity)) {
      result = {
        velocity,
        tissueVelocity,
        target: isTissue ? "myocardium" : target,
        valid: true,
        quality,
      };
    }
  }
  return result;
}
