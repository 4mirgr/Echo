import { describe, expect, it, vi } from "vitest";
import type { Acquisition, SpectralSample } from "./types";
import { initialState } from "./types";
import {
  aliasFrequency,
  effectivePrf,
  estimateGradient,
  integrateVti,
  nyquistVelocity,
  pressureAtPhase,
  projectVelocity,
  spectralSample,
} from "./physics";

const { acquisition } = vi.hoisted(() => ({ acquisition: vi.fn() }));
vi.mock("./anatomy", () => ({ getAcquisition: acquisition }));

const flow = (overrides: Partial<Acquisition> = {}): Acquisition => ({
  velocity: 1,
  tissueVelocity: 0.1,
  valid: true,
  quality: 1,
  target: "aortic-jet",
  ...overrides,
});
const cwSample = (overrides: Partial<SpectralSample> = {}): SpectralSample => ({
  mode: "CW",
  source: "model",
  gradientEligible: true,
  quality: 1,
  measuredVelocity: -4,
  displayedVelocity: -4,
  valid: true,
  aliased: false,
  clipped: false,
  target: "aortic-jet",
  nyquist: 5,
  ...overrides,
});

describe("Doppler projection and physical units", () => {
  it("uses toward-positive sign and normalizes the beam", () => {
    expect(projectVelocity([0, 0, 2], [0, 0, 3])).toBe(2);
    expect(projectVelocity([0, 0, -2], [0, 0, 1])).toBe(-2);
    expect(projectVelocity([1, 0, 0], [0, 0, 1])).toBe(0);
    expect(projectVelocity([0, 0, 2], [Math.sqrt(3), 0, 1])).toBeCloseTo(1);
  });
  it("handles degenerate or nonfinite vectors", () => {
    expect(projectVelocity([1, 2, 3], [0, 0, 0])).toBe(0);
    expect(projectVelocity([NaN, 0, 1], [0, 0, 1])).toBe(0);
  });
  it("converts MHz to Hz when calculating velocity Nyquist magnitude", () => {
    expect(nyquistVelocity(2500, 3)).toBeCloseTo(0.3208333333);
    expect(nyquistVelocity(4000, 2.5)).toBeCloseTo(0.616);
    expect(nyquistVelocity(0, 3)).toBe(0);
    expect(nyquistVelocity(2500, 0)).toBe(0);
    expect(nyquistVelocity(Infinity, 3)).toBe(0);
  });
  it("constrains requested PRF by depth in cm without increasing requested PRF", () => {
    expect(effectivePrf(10000, 10)).toBeCloseTo(7700);
    expect(effectivePrf(10000, 20)).toBeCloseTo(3850);
    expect(effectivePrf(2000, 10)).toBe(2000);
    expect(effectivePrf(4000, 0)).toBe(0);
    expect(effectivePrf(-1, 10)).toBe(0);
    expect(effectivePrf(4000, NaN)).toBe(0);
  });
});

describe("sampling aliases and baseline allocation", () => {
  it("wraps both frequency signs into a half-open default interval", () => {
    expect(aliasFrequency(600, 1000)).toBe(-400);
    expect(aliasFrequency(-600, 1000)).toBe(400);
    expect(aliasFrequency(500, 1000)).toBe(-500);
    expect(aliasFrequency(-500, 1000)).toBe(-500);
    expect(aliasFrequency(2600, 1000)).toBe(-400);
  });
  it("reallocates directional range instead of translating an already wrapped trace", () => {
    expect(aliasFrequency(600, 1000, 0.4)).toBeCloseTo(600);
    expect(aliasFrequency(-600, 1000, -0.4)).toBeCloseTo(-600);
    expect(aliasFrequency(-400, 1000, 0.4)).toBeCloseTo(600);
    expect(aliasFrequency(1600, 1000, 0.4)).toBeCloseTo(600);
    expect(aliasFrequency(-600, 1000, 1.2)).toBeCloseTo(1400);
  });
  it("never emits NaN for unavailable sampling parameters", () => {
    expect(aliasFrequency(100, 0)).toBe(0);
    expect(aliasFrequency(Infinity, 1000)).toBe(0);
    expect(aliasFrequency(600, 1000, NaN)).toBe(-400);
  });
});

describe("mode-specific spectral acquisition", () => {
  it("keeps measured physiology invariant under display inversion", () => {
    acquisition.mockReturnValue(flow({ velocity: 0.2 }));
    const state = initialState();
    state.mode = "PW";
    const normal = spectralSample(state, 0.2);
    state.settings.invert = true;
    const inverted = spectralSample(state, 0.2);
    expect(normal.measuredVelocity).toBe(0.2);
    expect(inverted.measuredVelocity).toBe(0.2);
    expect(inverted.displayedVelocity).toBeCloseTo(-normal.displayedVelocity);
  });
  it("moves the PW representative interval at fixed PRF and physiology", () => {
    const state = initialState();
    state.mode = "PW";
    state.settings.frequency = 2.5;
    state.settings.prf = 1000;
    const nyquist = nyquistVelocity(1000, 2.5);
    acquisition.mockReturnValue(flow({ velocity: 1.2 * nyquist }));
    const before = spectralSample(state, 0.2);
    state.settings.baseline = 0.4;
    const after = spectralSample(state, 0.2);
    expect(before.aliased).toBe(true);
    expect(before.displayedVelocity).toBeLessThan(0);
    expect(after.displayedVelocity).toBeCloseTo(after.measuredVelocity);
    expect(after.aliased).toBe(false);
    expect(after.nyquist).toBe(before.nyquist);
  });
  it("uses sample depth to constrain PW PRF", () => {
    acquisition.mockReturnValue(flow({ velocity: 0.8 }));
    const state = initialState();
    state.mode = "PW";
    state.settings.prf = 10000;
    state.settings.sampleDepth = 20;
    expect(spectralSample(state, 0.2).nyquist).toBeCloseTo(
      nyquistVelocity(3850, 2.5),
    );
  });
  it("CW never PW-wraps or depends on gate depth or PRF", () => {
    acquisition.mockReturnValue(flow({ velocity: -4 }));
    const state = initialState();
    state.mode = "CW";
    state.settings.velocityScale = 5;
    state.settings.sampleDepth = 0;
    state.settings.prf = 0;
    const sample = spectralSample(state, 0.2);
    expect(sample.valid).toBe(true);
    expect(sample.aliased).toBe(false);
    expect(sample.displayedVelocity).toBe(-4);
    expect(estimateGradient(sample).value).toBe(64);
  });
  it("marks CW scale overflow clipped and ineligible for a peak gradient", () => {
    acquisition.mockReturnValue(flow({ velocity: 5 }));
    const state = initialState();
    state.mode = "CW";
    state.settings.velocityScale = 4;
    const sample = spectralSample(state, 0.2);
    expect(sample.clipped).toBe(true);
    expect(sample.aliased).toBe(false);
    expect(sample.displayedVelocity).toBe(4);
    expect(sample.measuredVelocity).toBe(5);
    expect(estimateGradient(sample).value).toBeNull();
  });
  it("reallocates the CW display range with baseline without changing velocity or wrapping", () => {
    acquisition.mockReturnValue(flow({ velocity: 5 }));
    const state = initialState();
    state.mode = "CW";
    state.settings.velocityScale = 4;
    expect(spectralSample(state, 0.2).clipped).toBe(true);
    state.settings.baseline = 0.25; // display interval [-2, 6] m/s
    const shifted = spectralSample(state, 0.2);
    expect(shifted.measuredVelocity).toBe(5);
    expect(shifted.displayedVelocity).toBe(5);
    expect(shifted.clipped).toBe(false);
    expect(shifted.aliased).toBe(false);
  });
  it("TDI samples tissue instead of substituting blood velocity", () => {
    acquisition.mockReturnValue(
      flow({ velocity: 2, tissueVelocity: -0.12, target: "myocardium" }),
    );
    const state = initialState();
    state.mode = "TDI";
    const sample = spectralSample(state, 0.6);
    expect(sample.measuredVelocity).toBe(-0.12);
    expect(sample.displayedVelocity).toBeCloseTo(-0.12);
    expect(sample.gradientEligible).toBe(false);
  });
  it("filters cm/s below threshold without changing the modeled velocity", () => {
    acquisition.mockReturnValue(flow({ velocity: 0.04 }));
    const state = initialState();
    state.mode = "PW";
    state.settings.wallFilter = 5;
    const sample = spectralSample(state, 0.2);
    expect(sample.valid).toBe(false);
    expect(sample.displayedVelocity).toBe(0);
    expect(sample.measuredVelocity).toBe(0.04);
  });
  it("does not manufacture quantitative signals on reference media or no acquisition", () => {
    acquisition.mockReturnValue(flow());
    const state = initialState();
    state.mode = "CW";
    state.source = "reference";
    expect(spectralSample(state, 0.2).valid).toBe(false);
    state.source = "model";
    acquisition.mockReturnValue(flow({ valid: false }));
    expect(spectralSample(state, 0.2).valid).toBe(false);
    acquisition.mockReturnValue(flow({ velocity: NaN }));
    const sample = spectralSample(state, 0.2);
    expect(sample.valid).toBe(false);
    expect(Number.isFinite(sample.displayedVelocity)).toBe(true);
  });
});

describe("quantification eligibility", () => {
  it("uses velocity in m/s and squares the magnitude of an eligible jet", () => {
    expect(estimateGradient(cwSample()).value).toBe(64);
    expect(estimateGradient(cwSample({ measuredVelocity: 3 })).value).toBe(36);
  });
  it.each<Partial<SpectralSample>>([
    { valid: false },
    { aliased: true },
    { clipped: true },
    { gradientEligible: false },
    { mode: "PW" },
    { mode: "TDI" },
    { source: "reference" },
    { target: "mitral-inflow" },
    { target: "myocardium" },
    { measuredVelocity: NaN },
  ])("rejects unsuitable signals: %j", (overrides) => {
    const result = estimateGradient(cwSample(overrides));
    expect(result.value).toBeNull();
    expect(result.reason.length).toBeGreaterThan(0);
  });
  it("integrates VTI with irregular time intervals and converts m to cm", () => {
    expect(integrateVti([0, 1, 0], [0, 0.1, 0.2])).toBeCloseTo(10);
    expect(integrateVti([0, 2, 0], [0, 0.1, 0.4])).toBeCloseTo(40);
    expect(integrateVti([0, -1, 0], [0, 0.1, 0.2])).toBeCloseTo(-10);
    expect(integrateVti([1], [0])).toBeNull();
    expect(integrateVti([1, 1], [0, 0])).toBeNull();
    expect(integrateVti([1, NaN], [0, 1])).toBeNull();
  });
});

describe("illustrative pressure timeline", () => {
  it("is periodic, finite and contains expected illustrative scenario changes", () => {
    expect(pressureAtPhase(0, "normal")).toEqual(pressureAtPhase(1, "normal"));
    expect(pressureAtPhase(0.2, "normal").lv).toBeGreaterThan(
      pressureAtPhase(0.6, "normal").lv,
    );
    expect(pressureAtPhase(0.2, "as").lv).toBeGreaterThan(
      pressureAtPhase(0.2, "normal").lv,
    );
    expect(pressureAtPhase(0.3, "mr").la).toBeGreaterThan(
      pressureAtPhase(0.3, "normal").la,
    );
    for (const value of Object.values(pressureAtPhase(NaN, "normal")))
      expect(Number.isFinite(value)).toBe(true);
  });
});
