import { getAcquisition } from "./anatomy";
import type { Scenario, SimState, SpectralSample, Vec3 } from "./types";

const SOUND_SPEED = 1540; // m/s, conventional soft-tissue assumption
const finite = (value: number, fallback = 0): number =>
  Number.isFinite(value) ? value : fallback;
const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));
const positiveModulo = (value: number, period: number): number =>
  ((value % period) + period) % period;
const phaseOf = (phase: number): number => positiveModulo(finite(phase), 1);

/** Signed axial velocity in m/s: positive travels toward the transducer. */
export function projectVelocity(velocity: Vec3, towardBeam: Vec3): number {
  if (![...velocity, ...towardBeam].every(Number.isFinite)) return 0;
  const length = Math.hypot(...towardBeam);
  if (!(length > 0) || !Number.isFinite(length)) return 0;
  return finite(
    velocity.reduce(
      (sum, component, index) => sum + component * (towardBeam[index] / length),
      0,
    ),
  );
}

/**
 * Pick a representative in a PRF-wide interval. Baseline is a shift fraction;
 * moving it reallocates directional display range without adding bandwidth.
 * It cannot distinguish true frequencies separated by an integer PRF.
 */
export function aliasFrequency(
  frequency: number,
  prf: number,
  baseline = 0,
): number {
  if (!Number.isFinite(frequency) || !Number.isFinite(prf) || prf <= 0)
    return 0;
  const lower = (-0.5 + finite(baseline)) * prf;
  return finite(positiveModulo(frequency - lower, prf) + lower);
}

/** Projected (not angle-corrected) velocity magnitude for a centered PW scale. */
export function nyquistVelocity(prfHz: number, frequencyMHz: number): number {
  if (
    !Number.isFinite(prfHz) ||
    prfHz <= 0 ||
    !Number.isFinite(frequencyMHz) ||
    frequencyMHz <= 0
  )
    return 0;
  return finite((SOUND_SPEED * prfHz) / (4 * frequencyMHz * 1e6));
}

/** Ideal pulse-echo round-trip bound only; a real scanner also has overhead. */
export function effectivePrf(requestedHz: number, depthCm: number): number {
  if (
    !Number.isFinite(requestedHz) ||
    requestedHz <= 0 ||
    !Number.isFinite(depthCm) ||
    depthCm <= 0
  )
    return 0;
  return Math.min(requestedHz, SOUND_SPEED / ((2 * depthCm) / 100));
}

const JET_TARGETS = new Set(["aortic-jet", "mitral-regurgitation"]);

/** A synthetic snapshot derived from the same geometry/phase as the image. */
export function spectralSample(state: SimState, phase: number): SpectralSample {
  const acquisition = getAcquisition(state, phaseOf(phase));
  const settings = state.settings;
  const rawVelocity =
    state.mode === "TDI" ? acquisition.tissueVelocity : acquisition.velocity;
  const measuredVelocity = finite(rawVelocity);
  const spectralMode =
    state.mode === "PW" || state.mode === "CW" || state.mode === "TDI";
  const frequencyMHz = finite(settings.frequency);
  const wallFilterMps = Math.max(0, finite(settings.wallFilter)) / 100;
  const quality = clamp(finite(acquisition.quality), 0, 1);
  const validAcquisition =
    state.source === "model" &&
    spectralMode &&
    acquisition.valid &&
    quality > 0 &&
    Number.isFinite(rawVelocity) &&
    frequencyMHz > 0 &&
    Math.abs(measuredVelocity) > wallFilterMps;
  const displaySign = settings.invert ? -1 : 1;
  let displayedVelocity = 0;
  let aliased = false;
  let clipped = false;
  let valid = validAcquisition;
  let nyquist = 0;

  if (state.mode === "CW") {
    // CW scale is display extent. PRF and sample-depth settings are irrelevant.
    nyquist = Math.max(0, finite(settings.velocityScale));
    valid = valid && nyquist > 0;
    if (valid) {
      const display = displaySign * measuredVelocity;
      const lower = (-1 + 2 * finite(settings.baseline)) * nyquist;
      const upper = lower + 2 * nyquist;
      clipped = display < lower || display > upper;
      displayedVelocity = clamp(display, lower, upper);
    }
  } else {
    const prf = effectivePrf(settings.prf, settings.sampleDepth);
    nyquist = nyquistVelocity(prf, frequencyMHz);
    valid = valid && nyquist > 0;
    if (valid) {
      // Invert before selecting the representative so an asymmetric baseline
      // remains in its specified display interval after inversion.
      const frequency =
        (2 * frequencyMHz * 1e6 * measuredVelocity * displaySign) / SOUND_SPEED;
      const wrapped = aliasFrequency(frequency, prf, settings.baseline);
      aliased = Math.abs(wrapped - frequency) > Math.max(1e-8, prf * 1e-10);
      displayedVelocity = finite(
        (wrapped * SOUND_SPEED) / (2 * frequencyMHz * 1e6),
      );
    }
  }

  return {
    mode: state.mode,
    source: state.source,
    measuredVelocity,
    displayedVelocity,
    valid,
    aliased,
    clipped,
    target: acquisition.target,
    nyquist,
    quality,
    gradientEligible:
      valid && state.mode === "CW" && JET_TARGETS.has(acquisition.target),
  };
}

/** Simplified peak instantaneous Bernoulli gradient; never a chamber pressure. */
export function estimateGradient(sample: SpectralSample): {
  value: number | null;
  reason: string;
} {
  if (sample.source !== "model")
    return {
      value: null,
      reason: "Reference cine does not provide a modeled quantitative jet.",
    };
  if (!sample.valid || !Number.isFinite(sample.measuredVelocity))
    return { value: null, reason: "No valid measurable Doppler envelope." };
  if (sample.aliased)
    return {
      value: null,
      reason: "Aliased velocity cannot identify a quantitative peak.",
    };
  if (sample.clipped)
    return {
      value: null,
      reason: "The peak lies outside the displayed velocity scale.",
    };
  if (
    sample.mode !== "CW" ||
    !sample.gradientEligible ||
    !JET_TARGETS.has(sample.target)
  ) {
    return {
      value: null,
      reason: "Select an eligible CW stenotic or regurgitant jet.",
    };
  }
  const value = 4 * sample.measuredVelocity ** 2;
  if (!Number.isFinite(value))
    return {
      value: null,
      reason: "Velocity exceeds the supported numeric range.",
    };
  return {
    value,
    reason:
      "Simplified instantaneous gradient (mmHg); assumes negligible proximal velocity. Not an absolute pressure.",
  };
}

/** Signed VTI in cm, given m/s samples and monotonic timestamps in seconds. */
export function integrateVti(
  velocities: readonly number[],
  timesSeconds: readonly number[],
): number | null {
  if (velocities.length !== timesSeconds.length || velocities.length < 2)
    return null;
  if (![...velocities, ...timesSeconds].every(Number.isFinite)) return null;
  let integral = 0;
  for (let index = 1; index < velocities.length; index++) {
    const elapsed = timesSeconds[index] - timesSeconds[index - 1];
    if (!(elapsed > 0)) return null;
    integral += ((velocities[index - 1] + velocities[index]) * elapsed) / 2;
  }
  const centimeters = integral * 100;
  return Number.isFinite(centimeters) ? centimeters : null;
}

type Knot = readonly [number, number];
const smoothCurve = (phase: number, knots: readonly Knot[]): number => {
  for (let index = 1; index < knots.length; index++) {
    const [end, next] = knots[index];
    if (phase <= end) {
      const [start, previous] = knots[index - 1];
      const t = clamp((phase - start) / (end - start), 0, 1);
      return previous + (next - previous) * t * t * (3 - 2 * t);
    }
  }
  return knots[knots.length - 1][1];
};
const pulse = (phase: number, start: number, end: number): number =>
  phase <= start || phase >= end
    ? 0
    : Math.sin((Math.PI * (phase - start)) / (end - start)) ** 2;
const LV_PRESSURE: readonly Knot[] = [
  [0, 8],
  [0.04, 82],
  [0.06, 100],
  [0.19, 120],
  [0.38, 83],
  [0.46, 7],
  [0.72, 8],
  [0.82, 8],
  [0.94, 13],
  [1, 8],
];
const AO_PRESSURE: readonly Knot[] = [
  [0, 80],
  [0.06, 80],
  [0.19, 116],
  [0.38, 81],
  [0.395, 86],
  [0.46, 85],
  [1, 80],
];

/**
 * Illustrative teaching curves in mmHg only. Phase 0 is end-diastole/QRS onset.
 * These are not measured from cine, fitted patient data or a circulation solver.
 * Fixed illustrative amplitudes must not be used as diagnostic thresholds.
 */
export function pressureAtPhase(
  phase: number,
  scenario: Scenario,
): { lv: number; la: number; rv: number; aorta: number } {
  const p = phaseOf(phase);
  const ventricularPressure = smoothCurve(p, LV_PRESSURE);
  const ejection = pulse(p, 0.06, 0.38);
  const atrialContraction = pulse(p, 0.82, 0.98);
  const vWave = pulse(p, 0.16, 0.46);
  return {
    lv:
      ventricularPressure +
      (scenario === "as" ? 70 : scenario === "mr" ? -12 : 0) * ejection,
    la: 8 + 4 * atrialContraction + (scenario === "mr" ? 20 : 3) * vWave,
    rv: 4 + 22 * clamp((ventricularPressure - 8) / 112, 0, 1),
    aorta: smoothCurve(p, AO_PRESSURE),
  };
}
